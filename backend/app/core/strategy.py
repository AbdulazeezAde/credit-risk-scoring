"""Strategy Lab: policy simulation and cutoff frontier on the holdout portfolio."""
from __future__ import annotations

import math
from typing import Any

from .policy import (
    DEFAULT_POLICY,
    GRADE_BANDS,
    POLICY_LEVERS,
    PURPOSE_LABELS,
    loan_economics,
    policy_decision_fast,
    resolve_policy,
)

HARD_CAPS = {
    "hard_lti_cap": DEFAULT_POLICY["hard_lti_cap"],
    "hard_pti_cap": DEFAULT_POLICY["hard_pti_cap"],
    "min_credit_history": DEFAULT_POLICY["min_credit_history"],
    "min_employment": DEFAULT_POLICY["min_employment"],
}
ECONOMICS = {
    "lgd": DEFAULT_POLICY["lgd"],
    "funding_cost_rate": DEFAULT_POLICY["funding_cost_rate"],
    "servicing_cost_rate": DEFAULT_POLICY["servicing_cost_rate"],
    "avg_outstanding_factor": DEFAULT_POLICY["avg_outstanding_factor"],
    "term_months": DEFAULT_POLICY["term_months"],
}


def _rate(numerator: float, denominator: float) -> float:
    return round(float(numerator) / float(denominator), 4) if denominator else 0.0


def _empty_acc() -> dict[str, float]:
    return {
        "n": 0,
        "volume": 0.0,
        "sum_pd": 0.0,
        "sum_pd_amount": 0.0,
        "sum_apr_amount": 0.0,
        "interest": 0.0,
        "funding": 0.0,
        "servicing": 0.0,
        "expected_loss": 0.0,
        "expected_profit": 0.0,
        "actual_defaults": 0,
    }


def _add_approved(acc: dict[str, float], row: dict[str, Any]) -> None:
    amount = float(row["loan_amnt"])
    pd_ = float(row["pd"])
    apr = float(row["apr"])
    econ = loan_economics(amount, apr, pd_)
    acc["n"] += 1
    acc["volume"] += amount
    acc["sum_pd"] += pd_
    acc["sum_pd_amount"] += pd_ * amount
    acc["sum_apr_amount"] += apr * amount
    acc["interest"] += econ["interest_income"]
    acc["funding"] += econ["funding_cost"]
    acc["servicing"] += econ["servicing_cost"]
    acc["expected_loss"] += econ["expected_loss"]
    acc["expected_profit"] += econ["expected_profit"]
    acc["actual_defaults"] += int(row["actual"])


def _acc_metrics(acc: dict[str, float]) -> dict[str, float]:
    n = float(acc["n"])
    volume = float(acc["volume"])
    return {
        "approved_accounts": int(n),
        "approved_volume": round(volume, 2),
        "average_loan_size": round(volume / n, 2) if n else 0.0,
        "weighted_pd": _rate(acc["sum_pd_amount"], volume),
        "average_pd": _rate(acc["sum_pd"], n),
        "avg_apr": _rate(acc["sum_apr_amount"], volume),
        "actual_default_rate": _rate(acc["actual_defaults"], n),
        "expected_loss": round(acc["expected_loss"], 2),
        "expected_loss_rate": _rate(acc["expected_loss"], volume),
        "expected_profit": round(acc["expected_profit"], 2),
        "expected_profit_rate": _rate(acc["expected_profit"], volume),
        "expected_profit_per_approved": round(acc["expected_profit"] / n, 2) if n else 0.0,
        "interest_income": round(acc["interest"], 2),
        "funding_cost": round(acc["funding"], 2),
        "servicing_cost": round(acc["servicing"], 2),
    }


def _row_emp(row: dict[str, Any]) -> float | None:
    value = row.get("emp_length")
    if value is None:
        return None
    value = float(value)
    return None if math.isnan(value) else value


def _decision(row: dict[str, Any], policy: dict[str, Any]) -> str:
    return policy_decision_fast(
        score=float(row["score"]),
        lti=float(row["lti"]),
        pti=float(row["pti"]),
        prior_default=bool(row["prior_default"]),
        credit_history=float(row["credit_history"]),
        employment_length=_row_emp(row),
        policy=policy,
    )


def _evaluate(rows: list[dict[str, Any]], policy: dict[str, Any]) -> dict[str, Any]:
    total = len(rows)
    counts = {"APPROVE": 0, "REFER": 0, "DECLINE": 0}
    approved = _empty_acc()
    grade_totals: dict[str, int] = {band["grade"]: 0 for band in GRADE_BANDS}
    grade_approved: dict[str, dict[str, float]] = {band["grade"]: _empty_acc() for band in GRADE_BANDS}
    purpose_totals: dict[str, int] = {purpose: 0 for purpose in PURPOSE_LABELS}
    purpose_approved: dict[str, dict[str, float]] = {purpose: _empty_acc() for purpose in PURPOSE_LABELS}
    purpose_defaults: dict[str, int] = {purpose: 0 for purpose in PURPOSE_LABELS}

    for row in rows:
        decision = _decision(row, policy)
        counts[decision] += 1
        grade = row["grade"]
        purpose = row["purpose"]
        grade_totals[grade] += 1
        purpose_totals[purpose] += 1
        purpose_defaults[purpose] += int(row["actual"])
        if decision == "APPROVE":
            _add_approved(approved, row)
            _add_approved(grade_approved[grade], row)
            _add_approved(purpose_approved[purpose], row)

    approved_metrics = _acc_metrics(approved)
    metrics = {
        "total_accounts": total,
        "approved_accounts": counts["APPROVE"],
        "review_accounts": counts["REFER"],
        "declined_accounts": counts["DECLINE"],
        "approval_rate": _rate(counts["APPROVE"], total),
        "review_rate": _rate(counts["REFER"], total),
        "decline_rate": _rate(counts["DECLINE"], total),
        **approved_metrics,
    }

    by_grade = []
    for band in GRADE_BANDS:
        grade = band["grade"]
        part = _acc_metrics(grade_approved[grade])
        by_grade.append(
            {
                "grade": grade,
                "label": band["label"],
                "apr": band["apr"],
                "accounts": grade_totals[grade],
                "share": _rate(grade_totals[grade], total),
                "approval_rate": _rate(grade_approved[grade]["n"], grade_totals[grade]),
                **part,
            }
        )

    by_purpose = []
    for purpose, label in PURPOSE_LABELS.items():
        part = _acc_metrics(purpose_approved[purpose])
        by_purpose.append(
            {
                "purpose": purpose,
                "label": label,
                "accounts": purpose_totals[purpose],
                "portfolio_default_rate": _rate(purpose_defaults[purpose], purpose_totals[purpose]),
                "approval_rate": _rate(purpose_approved[purpose]["n"], purpose_totals[purpose]),
                **part,
            }
        )

    return {"metrics": metrics, "by_grade": by_grade, "by_purpose": by_purpose}


def _frontier(rows: list[dict[str, Any]], policy: dict[str, Any]) -> list[dict[str, Any]]:
    points = []
    for cutoff in range(560, 731, 5):
        trial = dict(policy)
        trial["approve_cutoff"] = cutoff
        trial["review_floor"] = min(int(policy["review_floor"]), cutoff)
        counts = {"APPROVE": 0, "REFER": 0, "DECLINE": 0}
        approved = _empty_acc()
        for row in rows:
            decision = _decision(row, trial)
            counts[decision] += 1
            if decision == "APPROVE":
                _add_approved(approved, row)
        part = _acc_metrics(approved)
        total = len(rows)
        points.append(
            {
                "cutoff": cutoff,
                "approval_rate": _rate(counts["APPROVE"], total),
                "review_rate": _rate(counts["REFER"], total),
                "decline_rate": _rate(counts["DECLINE"], total),
                "approved_volume": part["approved_volume"],
                "weighted_pd": part["weighted_pd"],
                "actual_default_rate": part["actual_default_rate"],
                "expected_loss": part["expected_loss"],
                "expected_profit": part["expected_profit"],
                "expected_profit_rate": part["expected_profit_rate"],
            }
        )
    return points


def _cache_key(policy: dict[str, Any]) -> tuple:
    return (
        int(policy["approve_cutoff"]),
        int(policy["review_floor"]),
        round(float(policy["max_lti"]), 4),
        round(float(policy["max_pti"]), 4),
        bool(policy["auto_decline_prior_default"]),
    )


def simulate(runtime: Any, overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    """Simulate a policy on the holdout portfolio, returning metrics and the cutoff frontier."""
    policy = resolve_policy(overrides)
    if policy["approve_cutoff"] < policy["review_floor"]:
        policy["review_floor"] = policy["approve_cutoff"]

    key = _cache_key(policy)
    if key not in runtime.strategy_cache:
        rows = runtime.portfolio_rows
        evaluation = _evaluate(rows, policy)
        result = {
            "policy": {
                **{lever: policy[lever] for lever in POLICY_LEVERS},
                **HARD_CAPS,
            },
            "economics": ECONOMICS,
            "metrics": evaluation["metrics"],
            "by_grade": evaluation["by_grade"],
            "by_purpose": evaluation["by_purpose"],
            "frontier": _frontier(rows, policy),
            "policy_version": "POL-2026.1",
            "portfolio": {
                "n": len(rows),
                "source": runtime.portfolio_meta.get("source"),
                "split": runtime.portfolio_meta.get("split"),
            },
        }
        runtime.strategy_cache[key] = result

    cached = runtime.strategy_cache[key]
    if key == _cache_key(DEFAULT_POLICY):
        cached["baseline_metrics"] = cached["metrics"]
    else:
        baseline = simulate(runtime, None)
        cached["baseline_metrics"] = baseline["metrics"]
    return cached
