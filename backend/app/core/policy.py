"""Credit policy, pricing grid and affordability mechanics.

The policy overlay is deliberately separate from the PD model: the model ranks
risk, while product and credit-policy rules decide what to do with that risk.
The same functions are used by the Decision Studio, the Strategy Lab and the
training-script sanity checks.
"""
from __future__ import annotations

import math
from typing import Any

POLICY_VERSION = "POL-2026.1"
PRODUCT_MAX_LOAN = 35_000.0
PRODUCT_MIN_LOAN = 500.0

# Keep aligned with ml/train_models.py DEFAULT_POLICY.
DEFAULT_POLICY: dict[str, Any] = {
    "approve_cutoff": 640,
    "review_floor": 600,
    "max_lti": 0.40,
    "max_pti": 0.20,
    "auto_decline_prior_default": True,
    "hard_lti_cap": 0.60,
    "hard_pti_cap": 0.35,
    "min_credit_history": 2.0,
    "min_employment": 1.0,
    "lgd": 0.65,
    "funding_cost_rate": 0.035,
    "servicing_cost_rate": 0.012,
    "avg_outstanding_factor": 0.54,
    "affordability_pti_cap": 0.20,
    "term_months": 36,
}

# Only these fields are exposed as policy levers in the Strategy Lab.
POLICY_LEVERS = [
    "approve_cutoff",
    "review_floor",
    "max_lti",
    "max_pti",
    "auto_decline_prior_default",
]

GRADE_BANDS = [
    {"grade": "A", "min_score": 685, "max_score": 850, "apr": 0.109, "label": "Prime", "description": "Lowest expected loss; best pricing tier."},
    {"grade": "B", "min_score": 660, "max_score": 684, "apr": 0.159, "label": "Near-prime", "description": "Strong profile with moderate risk."},
    {"grade": "C", "min_score": 635, "max_score": 659, "apr": 0.229, "label": "Core", "description": "Acceptable risk with a thin margin; policy-sensitive."},
    {"grade": "D", "min_score": 605, "max_score": 634, "apr": 0.299, "label": "Higher risk", "description": "Manual review or decline by policy."},
    {"grade": "E", "min_score": 300, "max_score": 604, "apr": 0.349, "label": "High risk", "description": "Declined under the baseline policy."},
]
APR_BY_GRADE = {row["grade"]: row["apr"] for row in GRADE_BANDS}
GRADE_BY_NAME = {row["grade"]: row for row in GRADE_BANDS}
GRADE_PROFILES = {row["grade"]: {"label": row["label"], "description": row["description"]} for row in GRADE_BANDS}

DECISION_LABELS = {
    "APPROVE": "Approve",
    "REFER": "Refer to human review",
    "DECLINE": "Decline",
}

POLICY_PRESETS = [
    {
        "id": "growth",
        "name": "Growth",
        "tagline": "Looser cutoff, wider affordability caps, manual review for prior defaults.",
        "policy": {
            "approve_cutoff": 620,
            "review_floor": 580,
            "max_lti": 0.50,
            "max_pti": 0.25,
            "auto_decline_prior_default": False,
        },
    },
    {
        "id": "balanced",
        "name": "Balanced",
        "tagline": "Baseline policy: 640 auto-approve cutoff, 40% LTI / 20% PTI caps.",
        "policy": {
            "approve_cutoff": 640,
            "review_floor": 600,
            "max_lti": 0.40,
            "max_pti": 0.20,
            "auto_decline_prior_default": True,
        },
    },
    {
        "id": "conservative",
        "name": "Conservative",
        "tagline": "Higher cutoff and tighter affordability overlays to protect loss rates.",
        "policy": {
            "approve_cutoff": 660,
            "review_floor": 620,
            "max_lti": 0.35,
            "max_pti": 0.18,
            "auto_decline_prior_default": True,
        },
    },
]

PURPOSE_LABELS = {
    "DEBTCONSOLIDATION": "Debt consolidation",
    "EDUCATION": "Education",
    "HOMEIMPROVEMENT": "Home improvement",
    "MEDICAL": "Medical",
    "PERSONAL": "Personal",
    "VENTURE": "Venture",
}
HOME_LABELS = {
    "RENT": "Renter",
    "MORTGAGE": "Mortgage holder",
    "OWN": "Homeowner",
    "OTHER": "Other home status",
}
AGE_BANDS = ["20-24", "25-29", "30-34", "35-39", "40+"]


def resolve_policy(overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    """Merge user-facing levers onto the default policy and normalise types."""
    policy = dict(DEFAULT_POLICY)
    if overrides:
        for key, value in overrides.items():
            if key in DEFAULT_POLICY and value is not None:
                policy[key] = value
    policy["approve_cutoff"] = int(policy["approve_cutoff"])
    policy["review_floor"] = int(policy["review_floor"])
    policy["max_lti"] = float(policy["max_lti"])
    policy["max_pti"] = float(policy["max_pti"])
    policy["auto_decline_prior_default"] = bool(policy["auto_decline_prior_default"])
    return policy


def preset_policies() -> list[dict[str, Any]]:
    out = []
    for preset in POLICY_PRESETS:
        out.append(
            {
                "id": preset["id"],
                "name": preset["name"],
                "tagline": preset["tagline"],
                "policy": {k: resolve_policy(preset["policy"])[k] for k in POLICY_LEVERS},
                "resolved": resolve_policy(preset["policy"]),
            }
        )
    return out


def grade_for_score(score: int | float) -> str:
    if score >= 685:
        return "A"
    if score >= 660:
        return "B"
    if score >= 635:
        return "C"
    if score >= 605:
        return "D"
    return "E"


def apr_for_grade(grade: str) -> float:
    return APR_BY_GRADE[grade]


def monthly_payment(principal: float, apr: float, months: int = 36) -> float:
    """Fully amortising monthly instalment."""
    if principal <= 0 or months <= 0:
        return 0.0
    r = apr / 12.0
    if r <= 0:
        return principal / months
    return principal * r / (1.0 - (1.0 + r) ** (-months))


def max_principal_for_payment(payment: float, apr: float, months: int = 36) -> float:
    """Largest principal serviced by a monthly payment at a given APR."""
    if payment <= 0 or months <= 0:
        return 0.0
    r = apr / 12.0
    if r <= 0:
        return payment * months
    return payment * (1.0 - (1.0 + r) ** (-months)) / r


def floor_to_100(amount: float) -> float:
    return float(math.floor(max(amount, 0.0) / 100.0) * 100)


def maximum_affordable_amount(
    annual_income: float,
    apr: float,
    months: int,
    pti_cap: float | None = None,
    lti_cap: float | None = None,
) -> float:
    """Indicative maximum principal within the bank's affordability overlays.

    Constrained by both the payment-to-income cap (at the applicant's grade APR)
    and the loan-to-income overlay; floored to the nearest $100.
    """
    policy = DEFAULT_POLICY
    cap_pti = policy["affordability_pti_cap"] if pti_cap is None else pti_cap
    cap_lti = policy["max_lti"] if lti_cap is None else lti_cap
    monthly_income = annual_income / 12.0
    max_payment = monthly_income * cap_pti
    by_payment = max_principal_for_payment(max_payment, apr, months)
    by_income = annual_income * cap_lti
    return floor_to_100(min(by_payment, by_income, PRODUCT_MAX_LOAN))


def _employment_ok(employment_length: float | None, policy: dict[str, Any]) -> bool:
    if employment_length is None:
        return False
    try:
        if math.isnan(float(employment_length)):
            return False
    except (TypeError, ValueError):
        return False
    return float(employment_length) >= policy["min_employment"]


def policy_decision_fast(
    score: float,
    lti: float,
    pti: float,
    prior_default: bool,
    credit_history: float,
    employment_length: float | None,
    policy: dict[str, Any],
) -> str:
    """Decision without audit trace — used by the strategy simulator."""
    hard_fail = (
        lti > policy["hard_lti_cap"]
        or pti > policy["hard_pti_cap"]
        or score < policy["review_floor"]
    )
    if hard_fail:
        return "DECLINE"
    overlay_fail = (
        score < policy["approve_cutoff"]
        or lti > policy["max_lti"]
        or pti > policy["max_pti"]
        or (prior_default and bool(policy["auto_decline_prior_default"]))
        or credit_history < policy["min_credit_history"]
        or not _employment_ok(employment_length, policy)
    )
    return "REFER" if overlay_fail else "APPROVE"


def evaluate_policy(
    score: float,
    lti: float,
    pti: float,
    prior_default: bool,
    credit_history: float,
    employment_length: float | None,
    policy: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Evaluate the policy overlay and return a decision plus audit trace."""
    policy = policy or DEFAULT_POLICY
    rules: list[dict[str, Any]] = []

    hard_lti_fail = lti > policy["hard_lti_cap"]
    hard_pti_fail = pti > policy["hard_pti_cap"]
    hard_fail = hard_lti_fail or hard_pti_fail
    rules.append(
        {
            "id": "hard_affordability",
            "rule": "Hard affordability caps",
            "status": "fail" if hard_fail else "pass",
            "detail": (
                f"LTI {lti:.1%} vs hard cap {policy['hard_lti_cap']:.0%}; "
                f"PTI {pti:.1%} vs hard cap {policy['hard_pti_cap']:.0%}"
            ),
        }
    )

    floor_fail = score < policy["review_floor"]
    rules.append(
        {
            "id": "score_floor",
            "rule": "Score above decline floor",
            "status": "fail" if floor_fail else "pass",
            "detail": f"Score {int(round(score))} vs decline floor {policy['review_floor']}",
        }
    )

    auto_score_fail = score < policy["approve_cutoff"]
    rules.append(
        {
            "id": "auto_score",
            "rule": "Auto-approve score threshold",
            "status": "refer" if auto_score_fail else "pass",
            "detail": f"Score {int(round(score))} vs auto-approve cutoff {policy['approve_cutoff']}",
        }
    )

    lti_overlay_fail = lti > policy["max_lti"]
    rules.append(
        {
            "id": "lti_overlay",
            "rule": "Loan-to-income overlay",
            "status": "refer" if lti_overlay_fail else "pass",
            "detail": f"LTI {lti:.1%} vs overlay cap {policy['max_lti']:.0%}",
        }
    )

    pti_overlay_fail = pti > policy["max_pti"]
    rules.append(
        {
            "id": "pti_overlay",
            "rule": "Payment-to-income overlay",
            "status": "refer" if pti_overlay_fail else "pass",
            "detail": f"PTI {pti:.1%} vs overlay cap {policy['max_pti']:.0%}",
        }
    )

    if prior_default and bool(policy["auto_decline_prior_default"]):
        prior_status = "refer"
        prior_detail = "Prior default on file — not eligible for auto-approval"
    elif prior_default:
        prior_status = "pass"
        prior_detail = "Prior default on file — manual review required when score is below cutoff"
    else:
        prior_status = "pass"
        prior_detail = "No prior default on file"
    rules.append(
        {
            "id": "prior_default",
            "rule": "Prior default overlay",
            "status": prior_status,
            "detail": prior_detail,
        }
    )

    credit_fail = credit_history < policy["min_credit_history"]
    rules.append(
        {
            "id": "credit_history",
            "rule": "Minimum credit history",
            "status": "refer" if credit_fail else "pass",
            "detail": f"{credit_history:g} years vs minimum {policy['min_credit_history']:g} years",
        }
    )

    emp_fail = not _employment_ok(employment_length, policy)
    if employment_length is None:
        emp_detail = f"Employment tenure not provided — minimum {policy['min_employment']:g} year required for auto-approval"
    else:
        emp_detail = f"{employment_length:g} years vs minimum {policy['min_employment']:g} year"
    rules.append(
        {
            "id": "employment",
            "rule": "Minimum employment tenure",
            "status": "refer" if emp_fail else "pass",
            "detail": emp_detail,
        }
    )

    if hard_fail or floor_fail:
        decision = "DECLINE"
    elif any(rule["status"] == "refer" for rule in rules):
        decision = "REFER"
    else:
        decision = "APPROVE"

    failed_hard = [rule["rule"] for rule in rules if rule["status"] == "fail"]
    refer_reasons = [rule["rule"] for rule in rules if rule["status"] == "refer"]
    return {
        "decision": decision,
        "decision_label": DECISION_LABELS[decision],
        "rules": rules,
        "hard_fail_reasons": failed_hard,
        "refer_reasons": refer_reasons,
    }


def loan_economics(
    principal: float,
    apr: float,
    pd: float,
    lgd: float | None = None,
    funding_cost_rate: float | None = None,
    servicing_cost_rate: float | None = None,
    avg_outstanding_factor: float | None = None,
) -> dict[str, float]:
    """Simplified unit economics for an amortising unsecured loan.

    Expected profit = net interest income − expected credit loss − servicing cost.
    Net interest uses the average outstanding balance factor over the term
    (0.54 ≈ the average balance of a 36-month level-payment loan). Funding cost
    is applied to the same average balance. No discounting or prepayment.
    """
    lgd = DEFAULT_POLICY["lgd"] if lgd is None else lgd
    funding = DEFAULT_POLICY["funding_cost_rate"] if funding_cost_rate is None else funding_cost_rate
    servicing_rate = DEFAULT_POLICY["servicing_cost_rate"] if servicing_cost_rate is None else servicing_cost_rate
    factor = DEFAULT_POLICY["avg_outstanding_factor"] if avg_outstanding_factor is None else avg_outstanding_factor
    principal = max(0.0, float(principal))
    pd = min(max(float(pd), 0.0), 1.0)
    interest_income = apr * factor * principal
    funding_cost = funding * factor * principal
    servicing_cost = servicing_rate * principal
    expected_loss = pd * lgd * principal
    expected_profit = interest_income - funding_cost - servicing_cost - expected_loss
    return {
        "principal": principal,
        "apr": apr,
        "pd": pd,
        "lgd": lgd,
        "interest_income": interest_income,
        "funding_cost": funding_cost,
        "servicing_cost": servicing_cost,
        "expected_loss": expected_loss,
        "expected_profit": expected_profit,
        "expected_profit_rate": expected_profit / principal if principal else 0.0,
        "expected_loss_rate": expected_loss / principal if principal else 0.0,
    }
