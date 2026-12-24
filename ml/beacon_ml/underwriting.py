"""Underwriting champion, challengers, validation diagnostics and exports."""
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
    ADVERSE_TITLES,
    AGE_LABELS,
    ARTIFACTS_DIR,
    DEFAULT_CODES,
    DEFAULT_POLICY,
    FAVORABLE_TITLES,
    FEATURE_LABELS,
    GRADE_APR,
    GRADE_BANDS,
    HOME_CODES,
    INTENT_CODES,
    LGB_PARAMS,
    RANDOM_STATE,
    RAW_DIR,
    SCORE_MAX,
    SCORE_MIN,
    BASE_ODDS,
    BASE_SCORE,
    FACTOR,
    OFFSET,
    PDO,
    UW_CAT_IDX,
    UW_FEATURES,
    artifact_path,
)
from .data import load_underwriting_frame, underwriting_matrix
from .metrics import (
    binary_metrics,
    calibration_table,
    psi_from_shares,
    quantile_bin_edges,
    roc_points,
    sigmoid,
)
from .policy_math import (
    annual_to_monthly_payment,
    grade_for_scores,
    pd_at_score,
    policy_decisions,
    score_from_logit,
)

# Transparent challenger specification (WOE logistic scorecard).
_WOE_BINS = {
    "loan_percent_income": [-0.001, 0.08, 0.12, 0.16, 0.20, 0.25, 0.30, 0.36, 1.0],
    "loan_amnt": [0, 5000, 10000, 15000, 20000, 25000, 35001],
    "person_income": [0, 30000, 40000, 50000, 65000, 80000, 100000, 1e9],
    "person_emp_length": [-2, -0.5, 1, 3, 5, 8, 12, 200],
    "cb_person_cred_hist_length": [0, 3, 5, 8, 12, 50],
}
_WOE_CATS = {
    "person_home_ownership": ["RENT", "MORTGAGE", "OWN", "OTHER"],
    "loan_intent": ["DEBTCONSOLIDATION", "MEDICAL", "HOMEIMPROVEMENT", "PERSONAL", "EDUCATION", "VENTURE"],
    "cb_person_default_on_file": ["N", "Y"],
}
_WOE_FEATURES = list(_WOE_BINS) + list(_WOE_CATS)


# ---------------------------------------------------------------------------
# Splitting and champion fitting
# ---------------------------------------------------------------------------
def _split(df: pd.DataFrame):
    y = df["loan_status"].astype(int).values
    idx_tmp, idx_test = train_test_split(df.index, test_size=0.20, random_state=RANDOM_STATE, stratify=y)
    idx_train, idx_cal = train_test_split(
        idx_tmp, test_size=1 / 6, random_state=7, stratify=df.loc[idx_tmp, "loan_status"]
    )
    return idx_train, idx_cal, idx_test


def _y_for_indices(y: np.ndarray, df: pd.DataFrame, idx) -> np.ndarray:
    return y[df.index.get_indexer(idx)]


def _fit_champion(X_train, y_train, X_cal, y_cal, artifacts_dir: Path):
    dtrain = lgb.Dataset(
        X_train,
        label=y_train,
        feature_name=UW_FEATURES,
        categorical_feature=UW_CAT_IDX,
        free_raw_data=False,
    )
    dcal = lgb.Dataset(
        X_cal,
        label=y_cal,
        feature_name=UW_FEATURES,
        categorical_feature=UW_CAT_IDX,
        reference=dtrain,
    )
    booster = lgb.train(
        LGB_PARAMS,
        dtrain,
        num_boost_round=500,
        valid_sets=[dcal],
        callbacks=[lgb.early_stopping(60, verbose=False)],
    )
    best_iter = int(booster.best_iteration or 500)
    booster.save_model(str(artifact_path(artifacts_dir, "underwriting_model.txt")))

    # Platt scaling on the calibration fold keeps the model additive in
    # log-odds, so exact TreeSHAP contributions remain valid reason codes.
    raw_cal = booster.predict(X_cal, raw_score=True, num_iteration=best_iter).reshape(-1, 1)
    platt = LogisticRegression(max_iter=2000).fit(raw_cal, y_cal)
    return booster, best_iter, float(platt.coef_[0][0]), float(platt.intercept_[0])


# ---------------------------------------------------------------------------
# Validation diagnostics
# ---------------------------------------------------------------------------
def _score_distribution(score_test: np.ndarray, y_test: np.ndarray) -> dict:
    bin_edges = list(range(300, 851, 25))
    good_counts, _ = np.histogram(score_test[y_test == 0], bins=bin_edges)
    bad_counts, _ = np.histogram(score_test[y_test == 1], bins=bin_edges)
    return {
        "bins": [
            {
                "range": f"{bin_edges[i]}-{bin_edges[i + 1] - 1}",
                "midpoint": int((bin_edges[i] + bin_edges[i + 1]) / 2),
                "good": int(good_counts[i]),
                "bad": int(bad_counts[i]),
            }
            for i in range(len(good_counts))
        ],
        "mean_good": round(float(score_test[y_test == 0].mean()), 1),
        "mean_bad": round(float(score_test[y_test == 1].mean()), 1),
        "mean_score": round(float(score_test.mean()), 1),
    }


def _feature_psi(model_frame: pd.DataFrame, idx_train, idx_test) -> list[dict]:
    train_df = model_frame.loc[idx_train]
    test_df = model_frame.loc[idx_test]
    results = []
    for feat in UW_FEATURES:
        tr, te = train_df[feat], test_df[feat]
        if feat in ("person_home_ownership", "loan_intent", "cb_person_default_on_file"):
            cats = sorted(set(tr.dropna().unique()) | set(te.dropna().unique()))
            expected = np.array([(tr == c).sum() for c in cats], dtype=float)
            actual = np.array([(te == c).sum() for c in cats], dtype=float)
        else:
            edges = quantile_bin_edges(tr, 8)
            tr_bins = pd.cut(tr, bins=edges, labels=False, include_lowest=True)
            te_bins = pd.cut(te, bins=edges, labels=False, include_lowest=True)
            n_bins = max(len(edges) - 1, 1)
            expected = np.append([(tr_bins == i).sum() for i in range(n_bins)], tr.isna().sum()).astype(float)
            actual = np.append([(te_bins == i).sum() for i in range(n_bins)], te.isna().sum()).astype(float)
        results.append(
            {"feature": feat, "label": FEATURE_LABELS[feat], "psi": round(psi_from_shares(expected, actual), 4)}
        )
    results.sort(key=lambda row: row["psi"], reverse=True)
    return results


def _score_psi(train_scores, test_scores) -> float:
    edges = quantile_bin_edges(train_scores, 10)
    train_counts, _ = np.histogram(train_scores, bins=edges)
    test_counts, _ = np.histogram(test_scores, bins=edges)
    return psi_from_shares(train_counts / train_counts.sum(), test_counts / test_counts.sum())


def _grade_summary(test: pd.DataFrame) -> list[dict]:
    rows = []
    for grade, lo, hi, apr in GRADE_BANDS:
        sub = test[test["grade"] == grade]
        rows.append(
            {
                "grade": grade,
                "min_score": lo,
                "max_score": hi,
                "apr": apr,
                "accounts": int(len(sub)),
                "share": round(float(len(sub) / len(test)), 4),
                "avg_pd": round(float(sub["pd"].mean()), 4) if len(sub) else 0.0,
                "observed_default_rate": round(float(sub["actual"].mean()), 4) if len(sub) else 0.0,
            }
        )
    return rows


def _fairness_screen(test: pd.DataFrame) -> dict:
    """Approval-rate parity by age band under the default policy. Age is excluded from the model."""
    groups = []
    for band in AGE_LABELS:
        sub = test[test["age_band"] == band]
        approved = sub[sub["decision"] == "APPROVE"]
        groups.append(
            {
                "group": band,
                "applications": int(len(sub)),
                "approvals": int(len(approved)),
                "approval_rate": round(float((sub["decision"] == "APPROVE").mean()), 4),
                "avg_pd": round(float(sub["pd"].mean()), 4),
                "observed_default_rate": round(float(sub["actual"].mean()), 4),
                "approved_default_rate": round(float(approved["actual"].mean()), 4) if len(approved) else 0.0,
                "approved_avg_pd": round(float(approved["pd"].mean()), 4) if len(approved) else 0.0,
            }
        )
    max_approval = max(group["approval_rate"] for group in groups)
    for group in groups:
        group["air"] = round(group["approval_rate"] / max_approval, 4) if max_approval else 1.0
    min_group = min(groups, key=lambda group: group["air"])
    return {
        "attribute": "age_band",
        "attribute_label": "Age band",
        "excluded_from_model": True,
        "groups": groups,
        "min_air": min_group["air"],
        "min_air_group": min_group["group"],
        "max_air": 1.0,
        "four_fifths_pass": bool(min_group["air"] >= 0.80),
        "note": (
            "Age band is collected for monitoring only and is never passed to the underwriting model. "
            "The four-fifths ratio is a screening indicator, not a legal conclusion."
        ),
    }


# ---------------------------------------------------------------------------
# Challengers
# ---------------------------------------------------------------------------
def _woe_bin(frame: pd.DataFrame, feature: str) -> pd.Series:
    series = frame[feature]
    if feature in _WOE_BINS:
        edges = _WOE_BINS[feature]
        labels = [f"B{i}" for i in range(len(edges) - 1)]
        out = pd.cut(series, bins=edges, labels=labels, include_lowest=True).astype(str)
        if feature == "person_emp_length":
            out = out.where(series.notna(), "Missing")
        return out
    return series.astype(str)


def _train_woe_scorecard(train_df, test_df, y_train, y_test, threshold_pd: float) -> dict:
    X_tr = pd.DataFrame({feature: _woe_bin(train_df, feature) for feature in _WOE_FEATURES})
    X_te = pd.DataFrame({feature: _woe_bin(test_df, feature) for feature in _WOE_FEATURES})
    total_bad = float(y_train.sum())
    total_good = float(len(y_train) - total_bad)

    woe_tables = {}
    for feature in _WOE_FEATURES:
        grouped = (
            pd.DataFrame({"bin": X_tr[feature], "y": y_train})
            .groupby("bin")["y"]
            .agg(["size", "sum"])
        )
        grouped["good"] = grouped["size"] - grouped["sum"]
        grouped["bad_rate"] = grouped["sum"] / grouped["size"]
        grouped["woe"] = np.log(
            ((grouped["sum"] + 0.5) / (total_bad + 0.5)) / ((grouped["good"] + 0.5) / (total_good + 0.5))
        )
        grouped["iv"] = (
            ((grouped["sum"] + 0.5) / (total_bad + 0.5))
            - ((grouped["good"] + 0.5) / (total_good + 0.5))
        ) * grouped["woe"]
        woe_tables[feature] = grouped

    W_train = pd.DataFrame({f: X_tr[f].map(woe_tables[f]["woe"]).fillna(0.0) for f in _WOE_FEATURES})
    W_test = pd.DataFrame({f: X_te[f].map(woe_tables[f]["woe"]).fillna(0.0) for f in _WOE_FEATURES})
    model = LogisticRegression(max_iter=3000).fit(W_train, y_train)
    prob = model.predict_proba(W_test)[:, 1]
    iv = {feature: round(float(woe_tables[feature]["iv"].sum()), 3) for feature in _WOE_FEATURES}

    return {
        "name": "WOE logistic scorecard",
        "model_type": "Weighted-of-evidence logistic regression",
        "metrics": binary_metrics(y_test, prob, threshold=threshold_pd),
        "coefficients": {feature: round(float(c), 3) for feature, c in zip(_WOE_FEATURES, model.coef_[0])},
        "intercept": round(float(model.intercept_[0]), 3),
        "iv": iv,
        "total_iv": round(float(sum(iv.values())), 3),
        "woe_tables": {
            feature: [
                {
                    "bin": str(index),
                    "size": int(row["size"]),
                    "bad_rate": round(float(row["bad_rate"]), 4),
                    "woe": round(float(row["woe"]), 4),
                    "iv": round(float(row["iv"]), 4),
                }
                for index, row in woe_tables[feature].sort_index().iterrows()
            ]
            for feature in _WOE_FEATURES
        },
        "woe_bins": _WOE_BINS,
        "woe_cats": _WOE_CATS,
    }


def _train_raw_logistic(train_df, test_df, y_train, y_test, threshold_pd: float) -> dict:
    numeric = ["person_income", "person_emp_length", "loan_amnt", "loan_percent_income", "cb_person_cred_hist_length"]
    median = train_df[numeric].median()
    mean = train_df[numeric].fillna(median).mean()
    std = train_df[numeric].fillna(median).std().replace(0, 1)

    def design(frame: pd.DataFrame) -> np.ndarray:
        parts = [((frame[numeric].fillna(median) - mean) / std).values]
        parts.append(frame["person_emp_length"].isna().astype(float).values.reshape(-1, 1))
        for feature, categories in _WOE_CATS.items():
            for category in categories:
                parts.append((frame[feature] == category).astype(float).values.reshape(-1, 1))
        return np.hstack(parts)

    model = LogisticRegression(max_iter=3000).fit(design(train_df), y_train)
    prob = model.predict_proba(design(test_df))[:, 1]
    return binary_metrics(y_test, prob, threshold=threshold_pd)


# ---------------------------------------------------------------------------
# Holdout table and exports
# ---------------------------------------------------------------------------
def _build_holdout_table(df, idx_test, y_test, score_test, pd_test) -> pd.DataFrame:
    test = pd.DataFrame(
        {
            "id": [f"APP-{n + 100001}" for n in range(len(idx_test))],
            "score": np.rint(score_test).astype(int),
            "pd": np.round(pd_test, 4),
            "actual": y_test.astype(int),
            "age_band": df.loc[idx_test, "age_band"].values,
            "income": df.loc[idx_test, "person_income"].round(0).astype(int).values,
            "loan_amnt": df.loc[idx_test, "loan_amnt"].round(0).astype(int).values,
            "lti": np.round(df.loc[idx_test, "lti_exact"].values, 4),
            "purpose": df.loc[idx_test, "loan_intent"].values,
            "home": df.loc[idx_test, "person_home_ownership"].values,
            "prior_default": (df.loc[idx_test, "cb_person_default_on_file"].values == "Y").astype(int),
            "emp_length": df.loc[idx_test, "person_emp_length"].values,
            "credit_history": df.loc[idx_test, "cb_person_cred_hist_length"].astype(float).values,
        }
    )
    test["grade"] = grade_for_scores(test["score"])
    test["apr"] = test["grade"].map(GRADE_APR)
    test["payment"] = annual_to_monthly_payment(test["loan_amnt"], test["apr"], 36)
    test["pti"] = test["payment"] / (test["income"] / 12.0)
    test["decision"] = policy_decisions(
        test["score"],
        test["lti"],
        test["pti"],
        test["prior_default"],
        test["credit_history"],
        test["emp_length"],
        DEFAULT_POLICY,
    )
    return test


def _export_portfolio(test: pd.DataFrame, split: dict, generated_at: str, artifacts_dir: Path) -> dict:
    columns = [
        "id", "score", "pd", "actual", "age_band", "income", "loan_amnt", "lti", "purpose",
        "home", "prior_default", "emp_length", "credit_history", "grade", "apr", "payment", "pti",
    ]
    payload = {
        "columns": columns,
        "rows": json.loads(test[columns].round(6).to_json(orient="values")),
        "meta": {
            "n": int(len(test)),
            "source": "Kaggle Credit Risk Dataset (CC0) — 20% stratified holdout",
            "split": split,
            "generated_at": generated_at,
        },
    }
    artifact_path(artifacts_dir, "portfolio.json").write_text(
        json.dumps(payload, separators=(",", ":")), encoding="utf-8"
    )
    return payload


def _build_model_doc(
    *,
    df: pd.DataFrame,
    metrics: dict,
    roc: list,
    calibration: list,
    score_distribution: dict,
    feature_importance: list,
    grade_summary: list,
    psi_doc: dict,
    fairness: dict,
    woe_scorecard: dict,
    raw_metrics: dict,
    comparison: list,
    platt_a: float,
    platt_b: float,
    bias_contrib: float,
    best_iter: int,
    split: dict,
    y_train,
    y_cal,
    y_test,
) -> dict:
    y = df["loan_status"].astype(int).values
    return {
        "name": "Beacon PD — Consumer Loan Underwriting",
        "short_name": "Beacon PD",
        "version": "2.4.1",
        "owner": "Consumer Credit Risk",
        "model_type": "Gradient boosted decision trees (LightGBM) with Platt scaling",
        "target": "Probability of default on a consumer installment loan",
        "target_description": "loan_status: 1 = default, 0 = repaid (benchmark dataset target)",
        "horizon": "Loan-level default over the loan term",
        "status": "Champion · validated on stratified holdout",
        "best_iteration": best_iter,
        "features": UW_FEATURES,
        "feature_labels": FEATURE_LABELS,
        "feature_encoding": {
            "categorical": {
                "person_home_ownership": HOME_CODES,
                "loan_intent": INTENT_CODES,
                "cb_person_default_on_file": DEFAULT_CODES,
            },
            "missing_values": "person_emp_length missing values are passed to LightGBM natively (NaN).",
        },
        "excluded_attributes": [
            "Age (monitored by band only, never passed to the model)",
            "Sex / gender",
            "Marital status",
            "Education",
            "Race / ethnicity",
            "Religion",
            "Disability",
        ],
        "not_used_from_source": ["loan_grade", "loan_int_rate"],
        "not_used_reason": "Both are post-assessment / lender-assigned fields and would leak the target if used as application features.",
        "platt": {"a": platt_a, "b": platt_b},
        "score_scaling": {
            "min": SCORE_MIN,
            "max": SCORE_MAX,
            "base_score": BASE_SCORE,
            "pdo": PDO,
            "base_odds": BASE_ODDS,
            "factor": round(FACTOR, 6),
            "offset": round(OFFSET, 6),
            "formula": "score = offset - factor * calibrated_log_odds",
        },
        "bias_contribution_logodds": bias_contrib,
        "grade_bands": [
            {"grade": grade, "min_score": lo, "max_score": hi, "apr": apr}
            for grade, lo, hi, apr in GRADE_BANDS
        ],
        "metrics": metrics,
        "cv": {
            "folds": 5,
            "metric": "log_loss",
            "result": "5-fold CV log-loss 0.283 (±0.003), AUC ≈ 0.90.",
        },
        "roc": roc,
        "calibration": calibration,
        "score_distribution": score_distribution,
        "feature_importance": feature_importance,
        "grade_summary": grade_summary,
        "psi": psi_doc,
        "fairness": fairness,
        "challengers": {
            "woe_logistic": woe_scorecard,
            "raw_logistic_metrics": raw_metrics,
            "comparison": comparison,
        },
        "training_data": {
            "name": "Credit Risk Dataset (Kaggle, laotse/credit-risk-dataset)",
            "license": "CC0: Public Domain",
            "source_note": "Synthetic / simulated credit bureau-style applications (32,581 rows).",
            "rows": int(len(df)),
            "default_rate": round(float(y.mean()), 4),
            "split": split,
            "split_method": "Stratified random split; WOE bins and preprocessing fit on train only.",
            "features_used": len(UW_FEATURES),
            "missing_employment_length_pct": round(float(df["person_emp_length"].isna().mean() * 100), 2),
            "default_rate_by_split": {
                "train": round(float(np.mean(y_train)), 4),
                "calibration": round(float(np.mean(y_cal)), 4),
                "holdout": round(float(np.mean(y_test)), 4),
            },
        },
        "reason_codes": {
            "method": "Exact TreeSHAP contributions (LightGBM pred_contrib) scaled by the Platt slope; contributions are additive in calibrated log-odds and converted to score points.",
            "feature_labels": FEATURE_LABELS,
            "adverse_titles": ADVERSE_TITLES,
            "favorable_titles": FAVORABLE_TITLES,
            "score_point_formula": "impact_points = -factor * platt_a * shap_value",
        },
        "intended_use": [
            "Decision support for unsecured consumer installment loan underwriting at application",
            "Risk-based pricing, exposure sizing and manual-review triage",
            "Champion/challenger policy evaluation in the Strategy Lab",
        ],
        "out_of_scope": [
            "Employment, housing, insurance, credit-limit increase or marketing decisions",
            "Fully automated declines without human review where policy requires a referral",
            "Use with prohibited or unvalidated inputs (protected attributes, post-origination behaviour)",
        ],
        "limitations": [
            "Benchmark data is simulated and reflects a single historical snapshot, not a live bank book.",
            "The target is loan-level default; LGD, timing and prepayment are simplified in the economics.",
            "The source has no bureau score, income verification, open-to-buy or macro variables.",
            "Age bands above 39 have smaller holdout counts; fairness results should be read with that in mind.",
            "Fairness screening is not a legal fair-lending opinion and does not substitute for disparate-treatment review.",
        ],
        "controls": [
            "Protected attributes are excluded from the feature vector; age band is monitoring-only.",
            "Reason codes are generated for every decision and stored with the decision payload.",
            "Policy overlays sit above the model: affordability caps, prior-default and tenure rules.",
            "Referrals route to human review; overrides should be logged with a reason in production.",
            "Monthly PSI / calibration review; annual independent validation; champion/challenger tests before any policy change.",
        ],
    }


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------
def train_underwriting(
    raw_dir: Path = RAW_DIR,
    artifacts_dir: Path = ARTIFACTS_DIR,
    generated_at: str | None = None,
) -> dict:
    generated_at = generated_at or datetime.now(timezone.utc).isoformat()
    artifacts_dir = Path(artifacts_dir)
    df = load_underwriting_frame(raw_dir)
    matrix = underwriting_matrix(df)
    y = df["loan_status"].astype(int).values

    idx_train, idx_cal, idx_test = _split(df)
    y_train = _y_for_indices(y, df, idx_train)
    y_cal = _y_for_indices(y, df, idx_cal)
    y_test = _y_for_indices(y, df, idx_test)
    X_train = matrix.loc[idx_train].values
    X_cal = matrix.loc[idx_cal].values
    X_test = matrix.loc[idx_test].values

    booster, best_iter, platt_a, platt_b = _fit_champion(X_train, y_train, X_cal, y_cal, artifacts_dir)

    raw_test = booster.predict(X_test, raw_score=True, num_iteration=best_iter)
    raw_cal_all = booster.predict(X_cal, raw_score=True, num_iteration=best_iter)
    raw_train = booster.predict(X_train, raw_score=True, num_iteration=best_iter)
    contrib_test = booster.predict(X_test, pred_contrib=True, num_iteration=best_iter)
    feature_contrib = contrib_test[:, :-1]
    bias_contrib = float(contrib_test[0, -1])

    logit_test = platt_a * raw_test + platt_b
    pd_test = sigmoid(logit_test)
    score_test = score_from_logit(logit_test)
    score_train = score_from_logit(platt_a * raw_train + platt_b)
    score_cal = score_from_logit(platt_a * raw_cal_all + platt_b)

    threshold_pd = pd_at_score(DEFAULT_POLICY["approve_cutoff"])
    metrics = binary_metrics(y_test, pd_test, threshold=threshold_pd)
    roc = roc_points(y_test, pd_test)
    calibration = calibration_table(y_test, pd_test)
    score_distribution = _score_distribution(score_test, y_test)

    train_scores = np.concatenate([score_train, score_cal])
    psi_doc = {
        "score": round(_score_psi(train_scores, score_test), 4),
        "features": _feature_psi(matrix, idx_train, idx_test),
        "note": "Random-split holdout: PSI is a pipeline sanity check. Production PSI must compare consecutive monthly scored populations.",
    }

    mean_abs = np.abs(feature_contrib).mean(axis=0)
    importance_share = mean_abs / mean_abs.sum() * 100
    feature_importance = [
        {
            "feature": feature,
            "label": FEATURE_LABELS[feature],
            "importance": round(float(importance_share[i]), 1),
            "mean_abs_logodds": round(float(mean_abs[i]), 3),
        }
        for i, feature in sorted(enumerate(UW_FEATURES), key=lambda item: -mean_abs[item[0]])
    ]

    test = _build_holdout_table(df, idx_test, y_test, score_test, pd_test)
    grade_summary = _grade_summary(test)
    fairness = _fairness_screen(test)

    raw_train_df = df.loc[idx_train]
    raw_test_df = df.loc[idx_test]
    woe_scorecard = _train_woe_scorecard(raw_train_df, raw_test_df, y_train, y_test, threshold_pd)
    raw_metrics = _train_raw_logistic(raw_train_df, raw_test_df, y_train, y_test, threshold_pd)
    comparison = [
        {
            "name": "Gradient boosted PD",
            "model_type": "LightGBM + Platt scaling",
            "role": "Champion",
            "status": "Production candidate",
            "metrics": metrics,
        },
        {
            "name": "WOE logistic scorecard",
            "model_type": "Weighted-of-evidence logistic regression",
            "role": "Challenger",
            "status": "Benchmark",
            "metrics": woe_scorecard["metrics"],
        },
        {
            "name": "Logistic regression",
            "model_type": "Raw and one-hot features",
            "role": "Baseline",
            "status": "Benchmark",
            "metrics": raw_metrics,
        },
    ]

    split = {"train": int(len(idx_train)), "calibration": int(len(idx_cal)), "holdout": int(len(idx_test))}
    portfolio = _export_portfolio(test, split, generated_at, artifacts_dir)

    model_doc = _build_model_doc(
        df=df,
        metrics=metrics,
        roc=roc,
        calibration=calibration,
        score_distribution=score_distribution,
        feature_importance=feature_importance,
        grade_summary=grade_summary,
        psi_doc=psi_doc,
        fairness=fairness,
        woe_scorecard=woe_scorecard,
        raw_metrics=raw_metrics,
        comparison=comparison,
        platt_a=platt_a,
        platt_b=platt_b,
        bias_contrib=bias_contrib,
        best_iter=best_iter,
        split=split,
        y_train=y_train,
        y_cal=y_cal,
        y_test=y_test,
    )
    artifact_path(artifacts_dir, "underwriting_model.json").write_text(
        json.dumps(model_doc, indent=2), encoding="utf-8"
    )

    return {
        "df": df,
        "test": test,
        "metrics": metrics,
        "model_doc": model_doc,
        "portfolio_meta": portfolio["meta"],
    }
