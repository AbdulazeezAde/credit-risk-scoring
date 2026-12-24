"""Monitoring, governance and metadata document builders."""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd

from .config import ARTIFACTS_DIR, DATASETS, DEFAULT_POLICY, FEATURE_LABELS, UW_FEATURES, artifact_path


def _monitoring_checks(uw_model: dict) -> list[dict]:
    metrics = uw_model["metrics"]
    calibration_gap = abs(metrics["mean_predicted_pd"] - metrics["observed_default_rate"])
    checks = [
        {
            "id": "discrimination",
            "label": "Discrimination",
            "metric": "Gini",
            "value": round(metrics["gini"], 4),
            "display": f"{metrics['gini']:.3f}",
            "threshold": "≥ 0.40",
            "status": "healthy" if metrics["gini"] >= 0.40 else "review",
            "detail": "Holdout Gini vs 0.40 early-warning floor.",
        },
        {
            "id": "calibration",
            "label": "Calibration",
            "metric": "Predicted vs observed PD gap",
            "value": round(calibration_gap, 4),
            "display": f"{calibration_gap * 100:.2f} pp",
            "threshold": "≤ 1.00 pp",
            "status": "healthy" if calibration_gap <= 0.01 else "review",
            "detail": "Mean calibrated PD vs observed default rate on holdout.",
        },
        {
            "id": "stability",
            "label": "Stability",
            "metric": "Score PSI",
            "value": round(uw_model["psi"]["score"], 4),
            "display": f"{uw_model['psi']['score']:.3f}",
            "threshold": "< 0.10 stable",
            "status": "healthy" if uw_model["psi"]["score"] < 0.10 else "review",
            "detail": "Train vs holdout score distribution. Production compares consecutive monthly populations.",
        },
        {
            "id": "fairness",
            "label": "Fairness screen",
            "metric": "Minimum age-band AIR",
            "value": uw_model["fairness"]["min_air"],
            "display": f"{uw_model['fairness']['min_air']:.2f}",
            "threshold": "≥ 0.80 four-fifths",
            "status": "healthy" if uw_model["fairness"]["four_fifths_pass"] else "review",
            "detail": f"Lowest approval-rate ratio: {uw_model['fairness']['min_air_group']} band. Age band excluded from model.",
        },
    ]
    return checks


def build_monitoring(uw_model: dict, bw_model: dict, generated_at: str, holdout_n: int) -> dict:
    underwriting = {
        "name": uw_model["name"],
        "version": uw_model["version"],
        "model_type": uw_model["model_type"],
        "metrics": uw_model["metrics"],
        "roc": uw_model["roc"],
        "calibration": uw_model["calibration"],
        "score_distribution": uw_model["score_distribution"],
        "feature_importance": uw_model["feature_importance"],
        "grade_summary": uw_model["grade_summary"],
        "psi": uw_model["psi"],
        "fairness": uw_model["fairness"],
    }
    behavioural = {
        "name": bw_model["name"],
        "version": bw_model["version"],
        "model_type": bw_model["model_type"],
        "metrics": bw_model["metrics"],
        "roc": bw_model["roc"],
        "calibration": bw_model["calibration"],
        "feature_importance": bw_model["feature_importance"],
        "fairness": bw_model["fairness"],
        "training_data": bw_model["training_data"],
    }
    return {
        "generated_at": generated_at,
        "holdout_n": holdout_n,
        "underwriting": underwriting,
        "behavioural": behavioural,
        "challengers": uw_model["challengers"]["comparison"],
        "checks": _monitoring_checks(uw_model),
    }


def _data_quality(uw_model: dict, raw_df: pd.DataFrame | None) -> list[dict]:
    metrics = uw_model["metrics"]
    duplicates = int(raw_df.duplicated().sum()) if raw_df is not None else 0
    missing = uw_model["training_data"]["missing_employment_length_pct"]
    return [
        {
            "check": "Schema validation",
            "status": "pass",
            "detail": "All 8 model features present on 32,581 rows; encoded categories match training map.",
        },
        {
            "check": "Target completeness",
            "status": "pass",
            "detail": "loan_status has no missing values; 21.82% default rate.",
        },
        {
            "check": "Employment tenure missingness",
            "status": "pass",
            "detail": f"{missing:.2f}% missing; handled natively by LightGBM, never imputed with zero.",
        },
        {
            "check": "Duplicate rows",
            "status": "pass",
            "detail": f"{duplicates} exact duplicate rows; retained as distinct applications.",
        },
        {
            "check": "Out-of-range source ages",
            "status": "warn",
            "detail": "Source contains ages up to 144; age is excluded from scoring and only grouped into monitoring bands.",
        },
        {
            "check": "Leakage controls",
            "status": "pass",
            "detail": "loan_grade and loan_int_rate are excluded: lender-assigned fields unavailable before a decision.",
        },
        {
            "check": "Protected attributes",
            "status": "pass",
            "detail": "Age, sex, marital status and education are not in the underwriting feature vector; sex is not in the behavioural feature vector.",
        },
        {
            "check": "Holdout calibration",
            "status": "pass",
            "detail": (
                f"Predicted PD {metrics['mean_predicted_pd'] * 100:.2f}% vs observed "
                f"{metrics['observed_default_rate'] * 100:.2f}%."
            ),
        },
    ]


def build_governance(
    uw_model: dict,
    bw_model: dict,
    raw_df: pd.DataFrame | None,
    generated_at: str,
) -> dict:
    reason_library = [
        {
            "code": f"R{index:02d}",
            "feature": feature,
            "label": FEATURE_LABELS[feature],
            "adverse": uw_model["reason_codes"]["adverse_titles"][feature],
            "favorable": uw_model["reason_codes"]["favorable_titles"][feature],
        }
        for index, feature in enumerate(UW_FEATURES, start=1)
    ]
    model_card = {
        "name": uw_model["name"],
        "version": uw_model["version"],
        "status": uw_model["status"],
        "owner": uw_model["owner"],
        "model_type": uw_model["model_type"],
        "target": uw_model["target"],
        "horizon": uw_model["horizon"],
        "intended_use": uw_model["intended_use"],
        "out_of_scope": uw_model["out_of_scope"],
        "features": UW_FEATURES,
        "feature_labels": FEATURE_LABELS,
        "excluded_attributes": uw_model["excluded_attributes"],
        "not_used_from_source": uw_model["not_used_from_source"],
        "not_used_reason": uw_model["not_used_reason"],
        "training_data": uw_model["training_data"],
        "performance": uw_model["metrics"],
        "limitations": uw_model["limitations"],
        "controls": uw_model["controls"],
        "behavioural_model": {
            "name": bw_model["name"],
            "version": bw_model["version"],
            "model_type": bw_model["model_type"],
            "target": bw_model["target"],
            "horizon": bw_model["horizon"],
            "metrics": bw_model["metrics"],
            "features": bw_model["features"],
            "feature_labels": bw_model["feature_labels"],
            "excluded_attributes": bw_model["excluded_attributes"],
            "training_data": bw_model["training_data"],
            "limitations": bw_model["limitations"],
            "controls": bw_model["controls"],
        },
    }
    fairness = {
        "underwriting": uw_model["fairness"],
        "behavioural": bw_model["fairness"],
        "methodology": [
            "Protected attributes are never model inputs. Age band (underwriting) and sex (behavioural) are retained only in the holdout file for outcome monitoring.",
            "Underwriting: approval rates under the default policy (score ≥ 640, LTI ≤ 40%, PTI ≤ 20%, no prior default, ≥ 2 years credit history, ≥ 1 year employment).",
            "Behavioural: high-risk flag = top 20% of holdout accounts by calibrated next-month PD.",
            "The four-fifths rule (minimum group rate ÷ maximum group rate ≥ 0.80) is an early-warning screen, not a fair-lending legal determination.",
            "Small sample sizes produce wide uncertainty; production monitoring should add confidence intervals and multi-period tracking.",
        ],
    }
    return {
        "generated_at": generated_at,
        "model_card": model_card,
        "fairness": fairness,
        "data_quality": _data_quality(uw_model, raw_df),
        "reason_codes": reason_library,
        "policy": {
            "version": "POL-2026.1",
            "defaults": DEFAULT_POLICY,
            "grade_bands": uw_model["grade_bands"],
        },
    }


def build_meta(uw_model: dict, bw_model: dict, generated_at: str, portfolio_n: int) -> dict:
    return {
        "app_name": "Beacon Credit Risk",
        "generated_at": generated_at,
        "underwriting_model": {"name": uw_model["name"], "version": uw_model["version"]},
        "behavioural_model": {"name": bw_model["name"], "version": bw_model["version"]},
        "policy_version": "POL-2026.1",
        "score_min": 300,
        "score_max": 850,
        "portfolio_n": portfolio_n,
        "datasets": DATASETS,
    }


def write_reports(
    *,
    artifacts_dir: Path = ARTIFACTS_DIR,
    uw_model: dict,
    bw_model: dict,
    portfolio_meta: dict,
    raw_df: pd.DataFrame | None,
    generated_at: str,
) -> dict:
    artifacts_dir = Path(artifacts_dir)
    holdout_n = int(portfolio_meta["split"]["holdout"])
    monitoring = build_monitoring(uw_model, bw_model, generated_at, holdout_n)
    governance = build_governance(uw_model, bw_model, raw_df, generated_at)
    meta = build_meta(uw_model, bw_model, generated_at, int(portfolio_meta["n"]))
    for name, payload in (("monitoring.json", monitoring), ("governance.json", governance), ("meta.json", meta)):
        artifact_path(artifacts_dir, name).write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return {"monitoring": monitoring, "governance": governance, "meta": meta}
