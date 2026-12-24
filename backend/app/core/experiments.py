"""Experiment design: sample-size planning for a challenger policy test."""
from __future__ import annotations

import math
from statistics import NormalDist
from typing import Any


def _normal_inv(p: float) -> float:
    return NormalDist().inv_cdf(p)


def per_arm_sample_size(p1: float, p2: float, alpha: float, power: float) -> int:
    """Two-sided two-proportion z-test sample size for one arm."""
    if p2 <= p1:
        raise ValueError("Treatment rate must be greater than the baseline rate for a positive lift.")
    if not (0.0 < p1 < 1.0 and 0.0 < p2 < 1.0):
        raise ValueError("Rates must lie strictly between 0 and 1.")
    z_alpha = _normal_inv(1.0 - alpha / 2.0)
    z_beta = _normal_inv(power)
    pbar = (p1 + p2) / 2.0
    numerator = (
        z_alpha * math.sqrt(2.0 * pbar * (1.0 - pbar))
        + z_beta * math.sqrt(p1 * (1.0 - p1) + p2 * (1.0 - p2))
    ) ** 2
    return int(math.ceil(numerator / ((p2 - p1) ** 2)))


def sample_size(payload: Any) -> dict[str, Any]:
    """Plan a controlled experiment for a challenger policy.

    ``variants`` includes the control. When more than two arms are used, a
    Bonferroni correction is applied to alpha so each challenger-vs-control
    comparison keeps the family-wise error rate near the requested level.
    """
    p1 = float(payload.baseline_rate)
    relative = float(payload.mde_relative)
    alpha = float(payload.alpha)
    power = float(payload.power)
    daily_traffic = int(payload.daily_traffic)
    variants = int(payload.variants)

    p2 = p1 * (1.0 + relative)
    if p2 >= 1.0:
        raise ValueError("The lifted treatment rate reaches or exceeds 100%. Choose a smaller relative MDE.")
    comparisons = variants - 1
    adjusted_alpha = alpha / comparisons if comparisons > 1 else alpha
    per_arm = per_arm_sample_size(p1, p2, adjusted_alpha, power)
    control_n = per_arm
    challenger_n = per_arm * comparisons
    total = per_arm * variants
    daily_per_arm = daily_traffic / variants
    duration_days = math.ceil(total / daily_traffic)
    absolute_lift = p2 - p1

    # Sensitivity curve: how the per-arm sample changes with the MDE.
    curve = []
    for mde_pct in [1, 2, 3, 5, 7.5, 10, 15, 20]:
        trial_relative = mde_pct / 100.0
        trial_p2 = p1 * (1.0 + trial_relative)
        if trial_p2 >= 1.0:
            continue
        trial_n = per_arm_sample_size(p1, trial_p2, adjusted_alpha, power)
        curve.append(
            {
                "relative_mde": round(trial_relative, 4),
                "relative_mde_pct": mde_pct,
                "absolute_lift": round(trial_p2 - p1, 4),
                "treatment_rate": round(trial_p2, 4),
                "sample_per_arm": trial_n,
                "total_sample": trial_n * variants,
                "duration_days": math.ceil(trial_n * variants / daily_traffic),
            }
        )

    # Approximate minimum detectable effect at the current traffic if run for 14/28 days.
    guidance = [
        "Randomise at the application level, after eligibility checks, so both arms see the same population.",
        "Pre-register the primary metric (e.g. approved default rate or expected profit per application) and guardrails (approval rate, complaints, manual-review load).",
        "Do not stop early on a significant result; run for the planned duration and analyse by intention-to-treat.",
        "For credit outcomes, wait for the performance window (e.g. 6–12 months of seasoning) before declaring a winner on default rate.",
        "Use a shadow/backtest on holdout data to sanity-check the challenger before exposing live customers.",
    ]

    return {
        "inputs": {
            "baseline_rate": round(p1, 4),
            "mde_relative": round(relative, 4),
            "mde_relative_pct": round(relative * 100, 2),
            "alpha": alpha,
            "power": power,
            "daily_traffic": daily_traffic,
            "variants": variants,
        },
        "design": {
            "treatment_rate": round(p2, 4),
            "absolute_lift": round(absolute_lift, 4),
            "relative_lift": round(relative, 4),
            "comparisons": comparisons,
            "bonferroni_adjusted": comparisons > 1,
            "adjusted_alpha": round(adjusted_alpha, 6),
            "z_alpha": round(_normal_inv(1.0 - adjusted_alpha / 2.0), 4),
            "z_beta": round(_normal_inv(power), 4),
            "test": "Two-sided two-proportion z-test",
        },
        "sample_per_arm": per_arm,
        "control_sample": control_n,
        "challenger_samples_total": challenger_n,
        "total_sample": total,
        "daily_traffic_per_arm": round(daily_per_arm, 1),
        "duration_days": duration_days,
        "duration_weeks": round(duration_days / 7.0, 1),
        "mde_curve": curve,
        "guidance": guidance,
        "interpretation": (
            f"With {daily_traffic:,} eligible applications per day split across {variants} arms, detecting a "
            f"{relative * 100:.1f}% relative change ({p1 * 100:.2f}% → {p2 * 100:.2f}%) needs about "
            f"{per_arm:,} applications per arm, or {total:,} in total — roughly {duration_days:,} days of traffic."
            + (
                f" Alpha is Bonferroni-adjusted to {adjusted_alpha:.4f} for {comparisons} comparisons."
                if comparisons > 1
                else ""
            )
        ),
    }
