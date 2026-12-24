"""Behavioural / collections scorecard training and exports."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split

from .config import (
    ARTIFACTS_DIR,
    BASE_ODDS,
    BASE_SCORE,
    BEHAVIOURAL_FEATURES,
    BEHAVIOURAL_LABELS,
    FACTOR,
    LGB_PARAMS,
    OFFSET,
    PDO,
    RANDOM_STATE,
    RAW_DIR,
    SCORE_MAX,
    SCORE_MIN,
    artifact_path,
)
from .data import behavioural_matrix, load_uci
from .metrics import binary_metrics, calibration_table, roc_points, sigmoid
from .policy_math import score_from_logit


def _split(frame: pd.DataFrame):
    idx_tmp, idx_test = train_test_split(
        frame.index, test_size=0.20, random_state=RANDOM_STATE, stratify=frame["y"]
    )
    idx_train, idx_cal = train_test_split(
        idx_tmp, test_size=1 / 6, random_state=7, stratify=frame.loc[idx_tmp, "y"]
    )
    return idx_train, idx_cal, idx_test


def _fit_champion(X_train, y_train, X_cal, y_cal, artifacts_dir: Path):
    dtrain = lgb.Dataset(X_train, label=y_train, feature_name=BEHAVIOURAL_FEATURES, free_raw_data=False)
    dcal = lgb.Dataset(X_cal, label=y_cal, feature_name=BEHAVIOURAL_FEATURES, reference=dtrain)
    booster = lgb.train(
        LGB_PARAMS,
        dtrain,
        num_boost_round=500,
        valid_sets=[dcal],
        callbacks=[lgb.early_stopping(50, verbose=False)],
    )
    best_iter = int(booster.best_iteration or 500)
    booster.save_model(str(artifact_path(artifacts_dir, "behavioural_model.txt")))
    raw_cal = booster.predict(X_cal, raw_score=True, num_iteration=best_iter).reshape(-1, 1)
    platt = LogisticRegression(max_iter=2000).fit(raw_cal, y_cal)
    return booster, best_iter, float(platt.coef_[0][0]), float(platt.intercept_[0])


def _fairness_screen(holdout: pd.DataFrame, flag_threshold: float) -> dict:
    """Flag-rate parity by sex. Sex is excluded from the model and used for monitoring only."""
    holdout = holdout.copy()
    holdout["high_risk_flag"] = holdout["pd"] >= flag_threshold
    sex_labels = holdout["SEX"].map({1: "Male", 2: "Female"}).fillna("Unknown")
    groups = []
    for group in ["Female", "Male"]:
        sub = holdout[sex_labels == group]
        flagged = sub[sub["high_risk_flag"]]
        groups.append(
            {
                "group": group,
                "accounts": int(len(sub)),
                "flagged": int(len(flagged)),
                "flag_rate": round(float(sub["high_risk_flag"].mean()), 4),
                "avg_pd": round(float(sub["pd"].mean()), 4),
                "observed_default_rate": round(float(sub["actual"].mean()), 4),
                "flagged_default_rate": round(float(flagged["actual"].mean()), 4) if len(flagged) else 0.0,
            }
        )
    max_flag = max(group["flag_rate"] for group in groups)
    for group in groups:
        group["air"] = round(group["flag_rate"] / max_flag, 4) if max_flag else 1.0
    min_group = min(groups, key=lambda group: group["air"])
    return {
        "attribute": "sex",
        "attribute_label": "Sex (source field, excluded from model)",
        "excluded_from_model": True,
        "flag_threshold_pd": round(flag_threshold, 4),
        "groups": groups,
        "min_air": min_group["air"],
        "min_air_group": min_group["group"],
        "max_air": 1.0,
        "four_fifths_pass": bool(min_group["air"] >= 0.80),
        "note": (
            "High-risk flag = top 20% of holdout accounts by behavioural PD (threshold shown). "
            "Sex is never passed to the model; flag rate parity is an outcome screen, not a legal conclusion."
        ),
    }


def _export_collections(holdout: pd.DataFrame, generated_at: str, artifacts_dir: Path) -> None:
    sample = holdout[holdout["balance"] > 0].sample(
        n=min(1300, int((holdout["balance"] > 0).sum())), random_state=42
    )
    rows = []
    for _, row in sample.iterrows():
        rows.append(
            {
                "id": f"CC-{int(row['ID']):06d}",
                "limit_bal": int(row["LIMIT_BAL"]),
                "balance": int(round(row["balance"])),
                "utilization": round(float(row["utilization"]), 3),
                "pay_0": int(row["pay_0_int"]),
                "months_delinq": int(row["months_delinq_int"]),
                "score": int(round(row["score"])),
                "pd": round(float(row["pd"]), 4),
                "actual_default": int(row["actual"]),
            }
        )
    payload = {
        "columns": ["id", "limit_bal", "balance", "utilization", "pay_0", "months_delinq", "score", "pd", "actual_default"],
        "rows": json.loads(pd.DataFrame(rows).to_json(orient="values")),
        "meta": {
            "n": len(rows),
            "source": "UCI Default of Credit Card Clients — positive-balance holdout sample",
            "generated_at": generated_at,
        },
    }
    artifact_path(artifacts_dir, "collections.json").write_text(
        json.dumps(payload, separators=(",", ":")), encoding="utf-8"
    )


def _build_model_doc(
    *,
    metrics: dict,
    roc: list,
    calibration: list,
    feature_importance: list,
    fairness: dict,
    platt_a: float,
    platt_b: float,
    best_iter: int,
    split: dict,
    total_rows: int,
    default_rate: float,
) -> dict:
    return {
        "name": "Beacon Behavioural Score",
        "short_name": "Beacon Behavioural",
        "version": "1.8.2",
        "owner": "Consumer Credit Risk — Collections & Retention",
        "model_type": "Gradient boosted decision trees (LightGBM) with Platt scaling",
        "target": "Probability of default next month (30+ days past due / default flag)",
        "target_description": "default payment next month: 1 = default, 0 = no default",
        "horizon": "Next month (30-day) default",
        "status": "Champion · behavioural / collections",
        "best_iteration": best_iter,
        "features": BEHAVIOURAL_FEATURES,
        "feature_labels": BEHAVIOURAL_LABELS,
        "excluded_attributes": [
            "Sex (monitored for flag-rate parity only)",
            "Age",
            "Education",
            "Marital status",
        ],
        "platt": {"a": platt_a, "b": platt_b},
        "score_scaling": {
            "min": SCORE_MIN,
            "max": SCORE_MAX,
            "base_score": BASE_SCORE,
            "pdo": PDO,
            "base_odds": BASE_ODDS,
            "factor": round(FACTOR, 6),
            "offset": round(OFFSET, 6),
        },
        "metrics": metrics,
        "roc": roc,
        "calibration": calibration,
        "feature_importance": feature_importance,
        "fairness": fairness,
        "training_data": {
            "name": "Default of Credit Card Clients (UCI Machine Learning Repository, ID 350)",
            "license": "CC BY 4.0",
            "source_note": "30,000 credit card accounts in Taiwan, April–September 2005; next-month default target.",
            "rows": total_rows,
            "default_rate": round(float(default_rate), 4),
            "split": split,
            "split_method": "Stratified random split; derived features computed before splitting.",
        },
        "intended_use": [
            "Prioritising early intervention, hardship, recovery and retention treatments",
            "Monthly behavioural monitoring and collections capacity planning",
        ],
        "out_of_scope": [
            "Credit limit decreases or adverse action without human review",
            "Any use of sex, age, education or marital status as a scoring input",
        ],
        "limitations": [
            "Single-market, single-period public benchmark (Taiwan, 2005); not representative of a current UK/US book.",
            "Next-month target is short-horizon; it should not be read as a lifetime PD.",
            "Treatment recovery rates and expected values in the UI are illustrative assumptions, not estimated causal uplifts.",
            "Fairness screen uses a binary sex field from the source; it does not cover all protected characteristics.",
        ],
        "controls": [
            "Protected attributes excluded from the feature vector.",
            "Treatment recommendations are decision support for collections agents, not automated enforcement.",
            "Recovery assumptions and treatment uplifts must be validated with a holdout experiment before production use.",
        ],
    }


def train_behavioural(
    raw_dir: Path = RAW_DIR,
    artifacts_dir: Path = ARTIFACTS_DIR,
    generated_at: str | None = None,
) -> tuple[dict, dict]:
    generated_at = generated_at or datetime.now(timezone.utc).isoformat()
    artifacts_dir = Path(artifacts_dir)
    frame = load_uci(raw_dir)
    matrix = behavioural_matrix(frame)
    y = frame["y"].astype(int).values

    idx_train, idx_cal, idx_test = _split(frame)
    pos = frame.index.get_indexer
    X_train, X_cal, X_test = matrix.loc[idx_train].values, matrix.loc[idx_cal].values, matrix.loc[idx_test].values
    y_train, y_cal, y_test = y[pos(idx_train)], y[pos(idx_cal)], y[pos(idx_test)]

    booster, best_iter, platt_a, platt_b = _fit_champion(X_train, y_train, X_cal, y_cal, artifacts_dir)

    raw_test = booster.predict(X_test, raw_score=True, num_iteration=best_iter)
    logit_test = platt_a * raw_test + platt_b
    pd_test = sigmoid(logit_test)
    score_test = score_from_logit(logit_test)
    metrics = binary_metrics(y_test, pd_test, threshold=0.5)
    roc = roc_points(y_test, pd_test)
    calibration = calibration_table(y_test, pd_test)

    contrib_test = booster.predict(X_test, pred_contrib=True, num_iteration=best_iter)
    mean_abs = np.abs(contrib_test[:, :-1]).mean(axis=0)
    share = mean_abs / mean_abs.sum() * 100
    feature_importance = [
        {
            "feature": feature,
            "label": BEHAVIOURAL_LABELS[feature],
            "importance": round(float(share[i]), 1),
            "mean_abs_logodds": round(float(mean_abs[i]), 3),
        }
        for i, feature in sorted(enumerate(BEHAVIOURAL_FEATURES), key=lambda item: -mean_abs[item[0]])
    ]

    holdout = frame.loc[idx_test].copy()
    holdout["score"] = score_test
    holdout["pd"] = pd_test
    holdout["actual"] = y_test
    flag_threshold = float(np.quantile(pd_test, 0.80))
    fairness = _fairness_screen(holdout, flag_threshold)

    holdout["balance"] = holdout["BILL_AMT1"].clip(lower=0)
    holdout["utilization"] = holdout["util_1"].clip(0, 1.5)
    holdout["pay_0_int"] = holdout["PAY_0"].clip(-2, 8).astype(int)
    holdout["months_delinq_int"] = holdout["months_delinq"].astype(int)
    _export_collections(holdout, generated_at, artifacts_dir)

    split = {"train": int(len(idx_train)), "calibration": int(len(idx_cal)), "holdout": int(len(idx_test))}
    doc = _build_model_doc(
        metrics=metrics,
        roc=roc,
        calibration=calibration,
        feature_importance=feature_importance,
        fairness=fairness,
        platt_a=platt_a,
        platt_b=platt_b,
        best_iter=best_iter,
        split=split,
        total_rows=int(len(frame)),
        default_rate=float(np.mean(y)),
    )
    artifact_path(artifacts_dir, "behavioural_model.json").write_text(
        json.dumps(doc, indent=2), encoding="utf-8"
    )
    return doc, metrics
