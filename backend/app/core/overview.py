"""Portfolio overview payload for the dashboard landing page."""
from __future__ import annotations

from typing import Any

from .policy import AGE_BANDS, DEFAULT_POLICY, GRADE_BANDS, POLICY_LEVERS, POLICY_VERSION, PURPOSE_LABELS
from .strategy import simulate


def build_overview(runtime: Any) -> dict[str, Any]:
    baseline = simulate(runtime, None)
    metrics = baseline["metrics"]
    underwriting = runtime.underwriting
    fairness = underwriting["fairness"]
    behavioural = runtime.behavioural
    collections_summary = runtime.collections["summary"]

    total = metrics["total_accounts"]
    mix = [
        {
            "id": "APPROVE",
            "label": "Approve",
            "accounts": metrics["approved_accounts"],
            "share": round(metrics["approved_accounts"] / total, 4),
        },
        {
            "id": "REFER",
            "label": "Refer to review",
            "accounts": metrics["review_accounts"],
            "share": round(metrics["review_accounts"] / total, 4),
        },
        {
            "id": "DECLINE",
            "label": "Decline",
            "accounts": metrics["declined_accounts"],
            "share": round(metrics["declined_accounts"] / total, 4),
        },
    ]

    grade_mix = [
        {
            "grade": row["grade"],
            "label": row["label"],
            "apr": row["apr"],
            "accounts": row["accounts"],
            "share": row["share"],
            "approval_rate": row["approval_rate"],
            "avg_pd": row["average_pd"],
            "actual_default_rate": row["actual_default_rate"],
            "approved_accounts": row["approved_accounts"],
        }
        for row in baseline["by_grade"]
    ]

    checks = runtime.monitoring["checks"]
    review_checks = [check for check in checks if check["status"] != "healthy"]

    return {
        "headline": {
            "portfolio_accounts": total,
            "approval_rate": metrics["approval_rate"],
            "review_rate": metrics["review_rate"],
            "decline_rate": metrics["decline_rate"],
            "approved_accounts": metrics["approved_accounts"],
            "approved_volume": metrics["approved_volume"],
            "average_loan_size": metrics["average_loan_size"],
            "weighted_pd": metrics["weighted_pd"],
            "actual_default_rate": metrics["actual_default_rate"],
            "expected_loss": metrics["expected_loss"],
            "expected_loss_rate": metrics["expected_loss_rate"],
            "expected_profit": metrics["expected_profit"],
            "expected_profit_rate": metrics["expected_profit_rate"],
            "expected_profit_per_approved": metrics["expected_profit_per_approved"],
            "avg_apr": metrics["avg_apr"],
            "collection_accounts": collections_summary["accounts"],
            "collection_balance": collections_summary["total_balance"],
            "collection_high_priority_accounts": collections_summary["high_priority_accounts"],
        },
        "decision_mix": mix,
        "grade_mix": grade_mix,
        "frontier": baseline["frontier"],
        "fairness": {
            "attribute_label": fairness["attribute_label"],
            "min_air": fairness["min_air"],
            "min_air_group": fairness["min_air_group"],
            "four_fifths_pass": fairness["four_fifths_pass"],
            "groups": [
                {
                    "group": group["group"],
                    "applications": group["applications"],
                    "approval_rate": group["approval_rate"],
                    "air": group["air"],
                }
                for group in fairness["groups"]
            ],
        },
        "monitoring": {
            "checks": checks,
            "review_count": len(review_checks),
            "status": "review" if review_checks else "healthy",
        },
        "models": {
            "underwriting": {
                "name": underwriting["name"],
                "version": underwriting["version"],
                "status": underwriting["status"],
                "auc": underwriting["metrics"]["auc"],
                "gini": underwriting["metrics"]["gini"],
                "ks": underwriting["metrics"]["ks"],
                "brier": underwriting["metrics"]["brier"],
                "log_loss": underwriting["metrics"]["log_loss"],
                "mean_predicted_pd": underwriting["metrics"]["mean_predicted_pd"],
                "observed_default_rate": underwriting["metrics"]["observed_default_rate"],
                "best_iteration": underwriting["best_iteration"],
                "features": len(underwriting["features"]),
                "training_rows": underwriting["training_data"]["rows"],
            },
            "behavioural": {
                "name": behavioural["name"],
                "version": behavioural["version"],
                "status": behavioural["status"],
                "auc": behavioural["metrics"]["auc"],
                "gini": behavioural["metrics"]["gini"],
                "ks": behavioural["metrics"]["ks"],
                "brier": behavioural["metrics"]["brier"],
                "log_loss": behavioural["metrics"]["log_loss"],
                "mean_predicted_pd": behavioural["metrics"]["mean_predicted_pd"],
                "observed_default_rate": behavioural["metrics"]["observed_default_rate"],
                "best_iteration": behavioural["best_iteration"],
                "features": len(behavioural["features"]),
                "training_rows": behavioural["training_data"]["rows"],
                "fairness_min_air": behavioural["fairness"]["min_air"],
            },
        },
        "policy": {
            "version": POLICY_VERSION,
            "levers": {lever: DEFAULT_POLICY[lever] for lever in POLICY_LEVERS},
            "hard_caps": {
                "hard_lti_cap": DEFAULT_POLICY["hard_lti_cap"],
                "hard_pti_cap": DEFAULT_POLICY["hard_pti_cap"],
                "min_credit_history": DEFAULT_POLICY["min_credit_history"],
                "min_employment": DEFAULT_POLICY["min_employment"],
            },
            "grade_bands": GRADE_BANDS,
        },
        "taxonomy": {
            "purposes": PURPOSE_LABELS,
            "age_bands": AGE_BANDS,
        },
        "recent_decisions": list(runtime.recent_decisions),
        "portfolio": {
            "n": total,
            "source": baseline["portfolio"]["source"],
            "split": baseline["portfolio"]["split"],
            "note": "Baseline policy simulated on the 20% stratified holdout of the Kaggle Credit Risk Dataset (simulated applications).",
        },
        "data_note": (
            "All metrics come from public benchmark datasets (Kaggle Credit Risk Dataset, CC0; UCI Default of Credit Card "
            "Clients, CC BY 4.0) and are not a live bank book. Economic and recovery assumptions are illustrative."
        ),
    }
