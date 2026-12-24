"""End-to-end underwriting decision: model score → policy → pricing → reasons."""
from __future__ import annotations

import math
import uuid
from datetime import datetime, timezone
from typing import Any

from ..schemas import DecisionRequest
from .policy import (
    AGE_BANDS,
    DECISION_LABELS,
    DEFAULT_POLICY,
    GRADE_PROFILES,
    HOME_LABELS,
    POLICY_VERSION,
    PRODUCT_MAX_LOAN,
    PRODUCT_MIN_LOAN,
    PURPOSE_LABELS,
    apr_for_grade,
    evaluate_policy,
    floor_to_100,
    loan_economics,
    maximum_affordable_amount,
    monthly_payment,
)
from .scoring import build_reason_codes, score_underwriting


def _round_money(value: float) -> float:
    return round(float(value), 2)


def _summary(
    decision: str,
    amount: float,
    apr: float,
    term: int,
    payment: float,
    pti: float,
    recommended_amount: float,
    refer_reasons: list[str],
    hard_fail_reasons: list[str],
) -> str:
    if decision == "APPROVE":
        return (
            f"Auto-approved for ${amount:,.0f} at {apr * 100:.2f}% APR over {term} months. "
            f"Monthly payment ${payment:,.2f} ({pti * 100:.1f}% of gross monthly income)."
        )
    if decision == "REFER":
        text = f"Referred to human review. {'; '.join(refer_reasons)}."
        if recommended_amount >= PRODUCT_MIN_LOAN:
            text += (
                f" Indicative amount if approved: ${recommended_amount:,.0f} at "
                f"{apr * 100:.2f}% APR over {term} months."
            )
        else:
            text += " No affordable exposure within the overlay caps."
        return text
    return f"Declined under policy. {'; '.join(hard_fail_reasons)}."


def decide(runtime: Any, payload: DecisionRequest) -> dict[str, Any]:
    """Run the full decisioning flow for one application."""
    doc = runtime.underwriting
    policy = DEFAULT_POLICY
    term = int(payload.term_months)
    amount = float(payload.loan_amount)
    income = float(payload.annual_income)
    lti = amount / income

    scored = score_underwriting(runtime, payload)
    score = scored["score"]
    grade = scored["grade"]
    pd = scored["pd"]
    apr = apr_for_grade(grade)

    monthly_income = income / 12.0
    payment = monthly_payment(amount, apr, term)
    pti = payment / monthly_income
    stressed_apr = apr + 0.03
    stressed_payment = monthly_payment(amount, stressed_apr, term)
    stressed_pti = stressed_payment / monthly_income
    residual_income = monthly_income - payment

    max_affordable = maximum_affordable_amount(income, apr, term)
    policy_result = evaluate_policy(
        score=score,
        lti=lti,
        pti=pti,
        prior_default=bool(payload.prior_default),
        credit_history=float(payload.credit_history_years),
        employment_length=payload.employment_length,
        policy=policy,
    )
    decision = policy_result["decision"]

    if decision == "APPROVE":
        approved_amount = amount
        recommended_amount = amount
    elif decision == "REFER":
        approved_amount = 0.0
        indicative = floor_to_100(min(amount, max_affordable))
        recommended_amount = indicative if indicative >= PRODUCT_MIN_LOAN else 0.0
    else:
        approved_amount = 0.0
        recommended_amount = 0.0

    basis_amount = recommended_amount if decision != "DECLINE" else 0.0
    economics = loan_economics(basis_amount, apr, pd)
    if decision == "REFER":
        economics_note = "Indicative economics if the referred application is approved at the recommended amount."
    elif decision == "APPROVE":
        economics_note = "Expected economics for the approved loan under the stated assumptions (36-month economics basis, no discounting)."
    else:
        economics_note = "No loan is originated under a decline; economics are zero."

    reasons = build_reason_codes(doc, scored, payload, lti)
    summary = _summary(
        decision=decision,
        amount=amount,
        apr=apr,
        term=term,
        payment=payment,
        pti=pti,
        recommended_amount=recommended_amount,
        refer_reasons=policy_result["refer_reasons"],
        hard_fail_reasons=policy_result["hard_fail_reasons"],
    )

    grade_profile = GRADE_PROFILES[grade]

    return {
        "decision_id": f"DEC-{uuid.uuid4().hex[:10].upper()}",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "source": "live",
        "model": {
            "name": doc["name"],
            "version": doc["version"],
            "model_type": doc["model_type"],
            "target": doc["target"],
            "horizon": doc["horizon"],
        },
        "policy": {
            "version": POLICY_VERSION,
            "approve_cutoff": policy["approve_cutoff"],
            "review_floor": policy["review_floor"],
            "max_lti": policy["max_lti"],
            "max_pti": policy["max_pti"],
            "auto_decline_prior_default": policy["auto_decline_prior_default"],
            "hard_lti_cap": policy["hard_lti_cap"],
            "hard_pti_cap": policy["hard_pti_cap"],
            "min_credit_history": policy["min_credit_history"],
            "min_employment": policy["min_employment"],
        },
        "decision": decision,
        "decision_label": DECISION_LABELS[decision],
        "decision_summary": summary,
        "score": score,
        "score_range": {"min": doc["score_scaling"]["min"], "max": doc["score_scaling"]["max"]},
        "grade": grade,
        "risk_profile": grade_profile["label"],
        "risk_profile_description": grade_profile["description"],
        "pd": round(pd, 6),
        "pd_percent": round(pd * 100, 2),
        "pricing": {
            "grade": grade,
            "grade_label": grade_profile["label"],
            "apr": apr,
            "apr_percent": round(apr * 100, 2),
            "term_months": term,
            "monthly_payment": _round_money(payment),
            "monthly_payment_on_recommended": _round_money(
                monthly_payment(recommended_amount, apr, term) if recommended_amount else 0.0
            ),
        },
        "offer": {
            "requested_amount": amount,
            "approved_amount": approved_amount,
            "recommended_amount": recommended_amount,
            "is_indicative": decision == "REFER",
            "max_affordable_amount": max_affordable,
            "product_min": PRODUCT_MIN_LOAN,
            "product_max": PRODUCT_MAX_LOAN,
        },
        "affordability": {
            "annual_income": income,
            "monthly_income": _round_money(monthly_income),
            "loan_to_income": round(lti, 4),
            "monthly_payment": _round_money(payment),
            "payment_to_income": round(pti, 4),
            "stressed_apr": round(stressed_apr, 4),
            "stressed_monthly_payment": _round_money(stressed_payment),
            "stressed_payment_to_income": round(stressed_pti, 4),
            "residual_income": _round_money(residual_income),
            "max_affordable_amount": max_affordable,
            "caps": {
                "lti_overlay": policy["max_lti"],
                "pti_overlay": policy["max_pti"],
                "lti_hard": policy["hard_lti_cap"],
                "pti_hard": policy["hard_pti_cap"],
                "affordability_pti": policy["affordability_pti_cap"],
            },
        },
        "reason_codes": reasons,
        "explainability": {
            "method": "TreeSHAP contributions, additive in calibrated log-odds and converted to score points.",
            "top_adverse": len(reasons["adverse"]),
            "top_positive": len(reasons["positive"]),
            "note": "Score points are relative to the model baseline; adverse items are the largest risk-increasing drivers.",
        },
        "decision_trace": policy_result["rules"],
        "economics": {
            "basis_amount": _round_money(basis_amount),
            "lgd": policy["lgd"],
            "funding_cost_rate": policy["funding_cost_rate"],
            "servicing_cost_rate": policy["servicing_cost_rate"],
            "avg_outstanding_factor": policy["avg_outstanding_factor"],
            "interest_income": _round_money(economics["interest_income"]),
            "funding_cost": _round_money(economics["funding_cost"]),
            "servicing_cost": _round_money(economics["servicing_cost"]),
            "expected_loss": _round_money(economics["expected_loss"]),
            "expected_profit": _round_money(economics["expected_profit"]),
            "expected_profit_rate": round(economics["expected_profit_rate"], 4),
            "expected_loss_rate": round(economics["expected_loss_rate"], 4),
            "note": economics_note,
        },
        "applicant": {
            "purpose": payload.purpose,
            "purpose_label": PURPOSE_LABELS[payload.purpose],
            "loan_amount": amount,
            "term_months": term,
            "annual_income": income,
            "employment_length": payload.employment_length,
            "home_ownership": payload.home_ownership,
            "home_ownership_label": HOME_LABELS[payload.home_ownership],
            "credit_history_years": payload.credit_history_years,
            "prior_default": bool(payload.prior_default),
            "age_band": payload.age_band,
            "loan_to_income": round(lti, 4),
        },
        "monitoring": {
            "age_band": payload.age_band,
            "age_band_used_in_model": False,
            "age_bands": AGE_BANDS,
            "note": "Age band is optional, never enters scoring, and is returned only for fair-lending monitoring.",
        },
    }
