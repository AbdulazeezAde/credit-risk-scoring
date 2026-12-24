"""Model validation and monitoring metrics."""
from __future__ import annotations

import math

import numpy as np
import pandas as pd
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score, roc_curve


def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def ks_statistic(y_true, prob) -> float:
    fpr, tpr, _ = roc_curve(y_true, prob)
    return float(np.max(tpr - fpr))


def binary_metrics(y_true, prob, threshold: float | None = None) -> dict:
    y_true = np.asarray(y_true)
    prob = np.asarray(prob)
    auc = float(roc_auc_score(y_true, prob))
    out = {
        "auc": round(auc, 4),
        "gini": round(2 * auc - 1, 4),
        "ks": round(ks_statistic(y_true, prob), 4),
        "brier": round(float(brier_score_loss(y_true, prob)), 4),
        "log_loss": round(float(log_loss(y_true, prob)), 4),
        "mean_predicted_pd": round(float(prob.mean()), 4),
        "observed_default_rate": round(float(y_true.mean()), 4),
    }
    if threshold is not None:
        pred = (prob >= threshold).astype(int)
        tp = int(((pred == 1) & (y_true == 1)).sum())
        tn = int(((pred == 0) & (y_true == 0)).sum())
        fp = int(((pred == 1) & (y_true == 0)).sum())
        fn = int(((pred == 0) & (y_true == 1)).sum())
        out.update(
            {
                "threshold": round(float(threshold), 4),
                "accuracy": round((tp + tn) / len(y_true), 4),
                "precision": round(tp / (tp + fp), 4) if (tp + fp) else 0.0,
                "recall": round(tp / (tp + fn), 4) if (tp + fn) else 0.0,
                "specificity": round(tn / (tn + fp), 4) if (tn + fp) else 0.0,
                "confusion_matrix": {"tp": tp, "tn": tn, "fp": fp, "fn": fn},
            }
        )
    return out


def roc_points(y_true, prob, n_points: int = 70) -> list[dict]:
    fpr, tpr, thr = roc_curve(y_true, prob)
    idx = np.unique(np.linspace(0, len(fpr) - 1, n_points).astype(int))
    points = []
    for i in idx:
        threshold = thr[i]
        if not np.isfinite(threshold):
            threshold = 1.0
        points.append(
            {
                "fpr": round(float(fpr[i]), 4),
                "tpr": round(float(tpr[i]), 4),
                "threshold": round(float(threshold), 4),
            }
        )
    return points


def calibration_table(y_true, prob, buckets: int = 10) -> list[dict]:
    frame = pd.DataFrame({"y": np.asarray(y_true), "p": np.asarray(prob)})
    frame["bucket"] = pd.qcut(frame["p"], buckets, labels=False, duplicates="drop")
    table = (
        frame.groupby("bucket")
        .agg(
            n=("y", "size"),
            predicted=("p", "mean"),
            observed=("y", "mean"),
            min_pd=("p", "min"),
            max_pd=("p", "max"),
        )
        .reset_index()
    )
    return [
        {
            "decile": int(i + 1),
            "n": int(row["n"]),
            "predicted": round(float(row["predicted"]), 4),
            "observed": round(float(row["observed"]), 4),
            "min_pd": round(float(row["min_pd"]), 4),
            "max_pd": round(float(row["max_pd"]), 4),
        }
        for i, row in table.iterrows()
    ]


def psi_from_shares(expected, actual, eps: float = 1e-6) -> float:
    expected = np.asarray(expected, dtype=float)
    actual = np.asarray(actual, dtype=float)
    expected = np.clip(expected, eps, None)
    actual = np.clip(actual, eps, None)
    expected = expected / expected.sum()
    actual = actual / actual.sum()
    return float(np.sum((actual - expected) * np.log(actual / expected)))


def quantile_bin_edges(values, n_bins: int = 10) -> np.ndarray:
    series = pd.Series(values).dropna()
    edges = np.unique(np.quantile(series, np.linspace(0, 1, n_bins + 1)))
    if len(edges) < 2:
        return np.array([-math.inf, math.inf])
    edges[0] = -math.inf
    edges[-1] = math.inf
    return edges
