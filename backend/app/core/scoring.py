"""Runtime scoring: LightGBM margins, Platt calibration, scores and reason codes."""
from __future__ import annotations

import math
from typing import Any

import numpy as np

from ..schemas import BehaviouralScoreRequest, DecisionRequest
from .policy import HOME_LABELS, PURPOSE_LABELS, grade_for_score

REASON_DETAILS = {
    "home": {
        "RENT": "Renter household",
        "MORTGAGE": "Mortgage holder",
        "OWN": "Homeowner",
        "OTHER": "Other home ownership status",
    }
}


def sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


def _reason_detail(feature: str, payload: DecisionRequest, lti: float) -> str:
    if feature == "person_income":
        return f"Annual income of ${payload.annual_income:,.0f}"
    if feature == "person_home_ownership":
        return REASON_DETAILS["home"][payload.home_ownership]
    if feature == "person_emp_length":
        if payload.employment_length is None:
            return "Employment tenure not provided"
        return f"{payload.employment_length:g} years of employment tenure"
    if feature == "loan_intent":
        return f"{PURPOSE_LABELS[payload.purpose]} loan"
    if feature == "loan_amnt":
        return f"Requested loan amount of ${payload.loan_amount:,.0f}"
    if feature == "loan_percent_income":
        return f"Loan-to-income ratio of {lti * 100:.1f}%"
    if feature == "cb_person_default_on_file":
        return "Prior default on file" if payload.prior_default else "No prior default on file"
    if feature == "cb_person_cred_hist_length":
        return f"{payload.credit_history_years:g} years of credit history"
    return str(feature)


def score_underwriting(runtime: Any, payload: DecisionRequest) -> dict[str, Any]:
    """Run the champion underwriting model and return score, PD, and SHAP values."""
    doc = runtime.underwriting
    booster = runtime.uw_booster
    enc = doc["feature_encoding"]["categorical"]
    lti = payload.loan_amount / payload.annual_income

    home_code = enc["person_home_ownership"][payload.home_ownership]
    intent_code = enc["loan_intent"][payload.purpose]
    prior_code = enc["cb_person_default_on_file"]["Y" if payload.prior_default else "N"]
    emp_value = float("nan") if payload.employment_length is None else float(payload.employment_length)

    row = [
        float(payload.annual_income),
        float(home_code),
        emp_value,
        float(intent_code),
        float(payload.loan_amount),
        float(lti),
        float(prior_code),
        float(payload.credit_history_years),
    ]
    arr = np.asarray([row], dtype=float)
    best_iter = int(doc["best_iteration"])

    raw_margin = float(booster.predict(arr, raw_score=True, num_iteration=best_iter)[0])
    platt = doc["platt"]
    calibrated_logit = float(platt["a"]) * raw_margin + float(platt["b"])
    pd = sigmoid(calibrated_logit)

    scaling = doc["score_scaling"]
    factor = float(scaling["factor"])
    offset = float(scaling["offset"])
    score_float = offset - factor * calibrated_logit
    score = int(round(min(max(score_float, float(scaling["min"])), float(scaling["max"]))))

    contrib = booster.predict(arr, pred_contrib=True, num_iteration=best_iter)
    contrib_row = np.asarray(contrib[0], dtype=float)
    shap_values = {
        feature: float(value) for feature, value in zip(doc["features"], contrib_row[:-1])
    }
    shap_bias = float(contrib_row[-1])

    return {
        "score": score,
        "score_float": round(score_float, 3),
        "grade": grade_for_score(score),
        "pd": pd,
        "pd_percent": round(pd * 100, 2),
        "raw_margin": raw_margin,
        "calibrated_logit": calibrated_logit,
        "shap": shap_values,
        "shap_bias": shap_bias,
        "factor": factor,
        "offset": offset,
        "platt_a": float(platt["a"]),
        "platt_b": float(platt["b"]),
    }


def build_reason_codes(
    doc: dict[str, Any],
    score_result: dict[str, Any],
    payload: DecisionRequest,
    lti: float,
) -> dict[str, list[dict[str, Any]]]:
    """Turn additive TreeSHAP contributions into adverse-action and positive reasons."""
    factor = score_result["factor"]
    platt_a = score_result["platt_a"]
    reasons_cfg = doc["reason_codes"]
    features: list[str] = doc["features"]

    items: list[dict[str, Any]] = []
    for index, feature in enumerate(features, start=1):
        shap_value = score_result["shap"][feature]
        impact_points = -factor * platt_a * shap_value
        direction = "adverse" if shap_value > 0 else "favorable"
        title = (
            reasons_cfg["adverse_titles"][feature]
            if shap_value > 0
            else reasons_cfg["favorable_titles"][feature]
        )
        items.append(
            {
                "code": f"R{index:02d}",
                "feature": feature,
                "feature_label": reasons_cfg["feature_labels"][feature],
                "title": title,
                "detail": _reason_detail(feature, payload, lti),
                "direction": direction,
                "impact_points": round(float(impact_points), 1),
                "impact_logodds": round(float(platt_a * shap_value), 4),
                "shap_logodds": round(float(shap_value), 4),
            }
        )

    adverse = sorted(
        [item for item in items if item["shap_logodds"] > 0], key=lambda i: i["shap_logodds"], reverse=True
    )[:4]
    positive = sorted(
        [item for item in items if item["shap_logodds"] < 0], key=lambda i: i["shap_logodds"]
    )[:3]
    return {"adverse": adverse, "positive": positive}


def score_behavioural(runtime: Any, payload: BehaviouralScoreRequest) -> dict[str, Any]:
    """Score one credit-card account with the behavioural model."""
    doc = runtime.behavioural
    booster = runtime.bw_booster
    row = [
        payload.limit_bal,
        payload.utilization,
        payload.avg_utilization,
        float(payload.pay_0),
        float(payload.max_delinquency),
        float(payload.delinquent_months),
        payload.pay_to_bill_6m,
        payload.payment_ratio_1,
        payload.bill_amount_1,
        payload.pay_amount_1,
    ]
    arr = np.asarray([row], dtype=float)
    best_iter = int(doc["best_iteration"])
    raw_margin = float(booster.predict(arr, raw_score=True, num_iteration=best_iter)[0])
    platt = doc["platt"]
    calibrated_logit = float(platt["a"]) * raw_margin + float(platt["b"])
    pd = sigmoid(calibrated_logit)
    scaling = doc["score_scaling"]
    score_float = float(scaling["offset"]) - float(scaling["factor"]) * calibrated_logit
    score = int(round(min(max(score_float, float(scaling["min"])), float(scaling["max"]))))

    contrib = np.asarray(booster.predict(arr, pred_contrib=True, num_iteration=best_iter)[0], dtype=float)
    drivers = []
    for feature, value in zip(doc["features"], contrib[:-1]):
        drivers.append(
            {
                "feature": feature,
                "label": doc["feature_labels"][feature],
                "direction": "risk-increasing" if value > 0 else "risk-reducing",
                "shap_logodds": round(float(value), 4),
                "impact_logodds": round(float(value) * float(platt["a"]), 4),
            }
        )
    drivers.sort(key=lambda d: abs(d["shap_logodds"]), reverse=True)

    if pd < 0.15:
        band = "Low"
    elif pd < 0.35:
        band = "Moderate"
    elif pd < 0.60:
        band = "Elevated"
    else:
        band = "High"

    return {
        "score": score,
        "score_band": band,
        "pd": round(pd, 4),
        "pd_percent": round(pd * 100, 2),
        "model": {"name": doc["name"], "version": doc["version"], "horizon": doc["horizon"]},
        "drivers": drivers[:5],
    }
