"""Collections & retention: queue enrichment, segmentation and treatment value.

The behavioural model scores each account for next-month default risk. This
module turns those scores into a working queue: segment, treatment, priority
and an illustrative expected-value calculation. Recovery rates and treatment
uplifts are explicit assumptions (not causal estimates) and are documented in
the response so the UI never presents them as measured truth.
"""
from __future__ import annotations

import math
from typing import Any

# Illustrative unit assumptions — validated with a holdout test before any
# production use. LGD applies to the balance at risk.
CARD_LGD = 0.80
# UCI balances are in New Taiwan dollars (2005). Converted at a fixed,
# illustrative rate so the queue reads in USD alongside the contact costs.
TWD_PER_USD = 32.5

TREATMENTS: dict[str, dict[str, Any]] = {
    "digital_nudge": {
        "id": "digital_nudge",
        "name": "Digital nudge + instalment offer",
        "channel": "App / SMS",
        "cost": 1.50,
        "uplift_pp": 0.06,
        "description": "Automated message with a pre-approved instalment plan for current accounts showing strain.",
    },
    "outbound_call": {
        "id": "outbound_call",
        "name": "Outbound call + hardship plan",
        "channel": "Phone",
        "cost": 14.00,
        "uplift_pp": 0.10,
        "description": "Agent-led call to agree a payment date or short hardship plan before roll rates accelerate.",
    },
    "recovery_specialist": {
        "id": "recovery_specialist",
        "name": "Recovery specialist / settlement review",
        "channel": "Specialist",
        "cost": 45.00,
        "uplift_pp": 0.14,
        "description": "Specialist review of aged delinquency, affordability and settlement options.",
    },
    "relationship_outreach": {
        "id": "relationship_outreach",
        "name": "Relationship check-in + limit review",
        "channel": "Banker",
        "cost": 6.00,
        "uplift_pp": 0.03,
        "description": "Proactive contact for low-risk, high-value accounts to protect the relationship.",
    },
    "low_touch": {
        "id": "low_touch",
        "name": "Low-touch statement reminder",
        "channel": "Email / SMS",
        "cost": 0.50,
        "uplift_pp": 0.03,
        "description": "Cost-effective fallback when a high-touch treatment exceeds the expected value at risk.",
    },
}

SEGMENTS: dict[str, dict[str, Any]] = {
    "early_intervention": {
        "id": "early_intervention",
        "label": "Early intervention",
        "description": "Current accounts (0 months past due) showing elevated behavioural risk.",
        "treatment": "digital_nudge",
    },
    "collections": {
        "id": "collections",
        "label": "Collections",
        "description": "Accounts 1–2 months past due; focus on curing before roll rate accelerates.",
        "treatment": "outbound_call",
    },
    "recovery": {
        "id": "recovery",
        "label": "Recovery",
        "description": "Accounts 3+ months past due; specialist assessment of recovery options.",
        "treatment": "recovery_specialist",
    },
    "retention": {
        "id": "retention",
        "label": "Retention",
        "description": "Current accounts with below-average behavioural risk; protect the relationship.",
        "treatment": "relationship_outreach",
    },
}

EARLY_INTERVENTION_PD = 0.15
LOW_TOUCH_THRESHOLD = 75.0  # below this priority and non-cost-effective → low-touch


def _clip(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def _band(priority: float) -> tuple[str, str]:
    if priority >= 75:
        return "P1", "P1 · Immediate"
    if priority >= 55:
        return "P2", "P2 · High"
    if priority >= 35:
        return "P3", "P3 · Standard"
    return "P4", "P4 · Monitor"


def _segment(pay_0: int, pd_: float) -> str:
    if pay_0 >= 3:
        return "recovery"
    if pay_0 >= 1:
        return "collections"
    if pd_ >= EARLY_INTERVENTION_PD:
        return "early_intervention"
    return "retention"


def build_collections(raw: dict[str, Any], behavioural_model: dict[str, Any]) -> dict[str, Any]:
    """Enrich the exported behavioural holdout into a prioritised contact queue."""
    columns = raw["columns"]
    rows = [dict(zip(columns, values)) for values in raw["rows"]]
    if not rows:
        raise ValueError("Collections sample is empty")

    balances = sorted(float(r["balance"]) / TWD_PER_USD for r in rows)
    pds = sorted(float(r["pd"]) for r in rows)
    n = len(rows)

    def pct(sorted_values: list[float], value: float) -> float:
        lo, hi = 0, len(sorted_values)
        while lo < hi:
            mid = (lo + hi) // 2
            if sorted_values[mid] < value:
                lo = mid + 1
            else:
                hi = mid
        return lo / max(len(sorted_values) - 1, 1)

    queue: list[dict[str, Any]] = []
    for r in rows:
        balance = float(r["balance"]) / TWD_PER_USD
        pd_ = float(r["pd"])
        pay_0 = int(r["pay_0"])
        months_delinq = int(r["months_delinq"])

        balance_pct = pct(balances, balance)
        pd_pct = pct(pds, pd_)
        pay_norm = _clip(pay_0, 0, 6) / 6.0
        months_norm = _clip(months_delinq, 0, 6) / 6.0
        severity = 0.6 * pay_norm + 0.4 * months_norm
        priority = 100.0 * (0.40 * balance_pct + 0.35 * pd_pct + 0.25 * severity)
        band_id, band_label = _band(priority)

        segment_id = _segment(pay_0, pd_)
        segment = SEGMENTS[segment_id]
        default_treatment = TREATMENTS[segment["treatment"]]

        base_rate = _clip(1.0 - pd_ * CARD_LGD, 0.05, 1.0)
        expected_recovery = balance * base_rate

        def value_for(treatment: dict[str, Any]) -> tuple[float, float, float]:
            rate = _clip(base_rate + treatment["uplift_pp"], 0.0, 1.0)
            recovery = balance * rate
            net = recovery - expected_recovery - treatment["cost"]
            return recovery, net, treatment["cost"]

        treatment = default_treatment
        recovery, net, cost = value_for(treatment)
        if net <= 0 and segment_id != "retention":
            fallback = TREATMENTS["low_touch"]
            recovery, net, cost = value_for(fallback)
            treatment = fallback

        queue.append(
            {
                "id": r["id"],
                "balance": int(round(balance)),
                "credit_limit": int(round(float(r["limit_bal"]) / TWD_PER_USD)),
                "utilization": round(float(r["utilization"]), 3),
                "pay_0": pay_0,
                "months_delinquent": months_delinq,
                "delinquency_bucket": "3+ months" if pay_0 >= 3 else ("1–2 months" if pay_0 >= 1 else "Current"),
                "score": int(r["score"]),
                "pd": round(pd_, 4),
                "pd_percent": round(pd_ * 100, 1),
                "segment": segment_id,
                "segment_label": segment["label"],
                "treatment": treatment["id"],
                "treatment_name": treatment["name"],
                "channel": treatment["channel"],
                "priority_score": round(priority, 1),
                "priority_band": band_id,
                "priority_label": band_label,
                "expected_recovery_baseline": round(expected_recovery, 2),
                "expected_recovery_treatment": round(recovery, 2),
                "cost": round(cost, 2),
                "incremental_value": round(recovery - expected_recovery, 2),
                "net_value": round(net, 2),
                "actual_default": int(r["actual_default"]),
            }
        )

    queue.sort(key=lambda row: row["priority_score"], reverse=True)
    for index, row in enumerate(queue, start=1):
        row["rank"] = index

    total_balance = sum(row["balance"] for row in queue)
    total_baseline = sum(row["expected_recovery_baseline"] for row in queue)
    total_treatment_recovery = sum(row["expected_recovery_treatment"] for row in queue)
    total_cost = sum(row["cost"] for row in queue)
    total_net = sum(row["net_value"] for row in queue)
    weighted_pd = sum(row["pd"] * row["balance"] for row in queue) / total_balance if total_balance else 0.0

    # Segment summaries
    segment_summaries = []
    for segment_id, segment in SEGMENTS.items():
        members = [row for row in queue if row["segment"] == segment_id]
        bal = sum(row["balance"] for row in members)
        segment_summaries.append(
            {
                "id": segment_id,
                "label": segment["label"],
                "description": segment["description"],
                "accounts": len(members),
                "share": round(len(members) / n, 4),
                "balance": bal,
                "balance_share": round(bal / total_balance, 4) if total_balance else 0.0,
                "avg_pd": round(sum(row["pd"] for row in members) / len(members), 4) if members else 0.0,
                "weighted_pd": round(
                    sum(row["pd"] * row["balance"] for row in members) / bal, 4
                )
                if bal
                else 0.0,
                "avg_score": round(sum(row["score"] for row in members) / len(members), 1) if members else 0.0,
                "observed_default_rate": round(
                    sum(row["actual_default"] for row in members) / len(members), 4
                )
                if members
                else 0.0,
                "expected_recovery_baseline": round(sum(row["expected_recovery_baseline"] for row in members), 2),
                "expected_recovery_treatment": round(sum(row["expected_recovery_treatment"] for row in members), 2),
                "treatment_cost": round(sum(row["cost"] for row in members), 2),
                "incremental_recovery": round(
                    sum(row["incremental_value"] for row in members), 2
                ),
                "net_value": round(sum(row["net_value"] for row in members), 2),
                "default_treatment": segment["treatment"],
            }
        )

    # Treatment summaries
    treatment_summaries = []
    for treatment_id, treatment in TREATMENTS.items():
        members = [row for row in queue if row["treatment"] == treatment_id]
        if not members:
            continue
        treatment_summaries.append(
            {
                "id": treatment_id,
                "name": treatment["name"],
                "channel": treatment["channel"],
                "description": treatment["description"],
                "cost_per_account": treatment["cost"],
                "uplift_pp": treatment["uplift_pp"],
                "accounts": len(members),
                "balance": sum(row["balance"] for row in members),
                "treatment_cost": round(sum(row["cost"] for row in members), 2),
                "incremental_recovery": round(sum(row["incremental_value"] for row in members), 2),
                "net_value": round(sum(row["net_value"] for row in members), 2),
                "cost_per_dollar_recovered": round(
                    sum(row["cost"] for row in members) / sum(row["incremental_value"] for row in members), 2
                )
                if sum(row["incremental_value"] for row in members) > 0
                else None,
            }
        )
    treatment_summaries.sort(key=lambda row: row["net_value"], reverse=True)

    # Priority band summaries
    band_order = [("P1", "P1 · Immediate"), ("P2", "P2 · High"), ("P3", "P3 · Standard"), ("P4", "P4 · Monitor")]
    priority_bands = []
    for band_id, band_label in band_order:
        members = [row for row in queue if row["priority_band"] == band_id]
        priority_bands.append(
            {
                "id": band_id,
                "label": band_label,
                "accounts": len(members),
                "share": round(len(members) / n, 4),
                "balance": sum(row["balance"] for row in members),
                "net_value": round(sum(row["net_value"] for row in members), 2),
            }
        )

    delinquency_mix = []
    for label in ["Current", "1–2 months", "3+ months"]:
        members = [row for row in queue if row["delinquency_bucket"] == label]
        delinquency_mix.append(
            {
                "label": label,
                "accounts": len(members),
                "share": round(len(members) / n, 4),
                "balance": sum(row["balance"] for row in members),
                "observed_default_rate": round(
                    sum(row["actual_default"] for row in members) / len(members), 4
                )
                if members
                else 0.0,
            }
        )

    model_metrics = behavioural_model["metrics"]
    fairness = behavioural_model["fairness"]

    return {
        "meta": {
            "n": n,
            "source": raw["meta"].get("source"),
            "generated_at": raw["meta"].get("generated_at"),
            "model": {
                "name": behavioural_model["name"],
                "version": behavioural_model["version"],
                "target": behavioural_model["target"],
                "horizon": behavioural_model["horizon"],
                "auc": model_metrics["auc"],
                "gini": model_metrics["gini"],
                "brier": model_metrics["brier"],
                "observed_default_rate": model_metrics["observed_default_rate"],
            },
            "assumptions": {
                "card_lgd": CARD_LGD,
                "fx_twd_per_usd": TWD_PER_USD,
                "currency_note": "UCI balances are in New Taiwan dollars (2005); converted to USD at a fixed illustrative rate of NT$32.5/USD.",
                "base_recovery_formula": "balance × clamp(1 − PD × LGD, 0.05, 1)",
                "treatment_uplifts": "Illustrative percentage-point additions to the recovery rate; not causal estimates.",
                "priority_formula": "100 × (0.40 × balance percentile + 0.35 × PD percentile + 0.25 × delinquency severity)",
                "early_intervention_pd": EARLY_INTERVENTION_PD,
                "cost_basis": "Fully-loaded cost per contact in USD (illustrative).",
            },
            "fairness": {
                "attribute_label": fairness["attribute_label"],
                "four_fifths_pass": fairness["four_fifths_pass"],
                "min_air": fairness["min_air"],
                "min_air_group": fairness["min_air_group"],
            },
            "note": (
                "Recovery rates, costs and uplifts are illustrative planning assumptions for decision support. "
                "They are not estimated causal treatment effects and should be validated in a controlled test "
                "before production use."
            ),
        },
        "summary": {
            "accounts": n,
            "total_balance": total_balance,
            "average_balance": round(total_balance / n, 2),
            "average_pd": round(sum(row["pd"] for row in queue) / n, 4),
            "weighted_pd": round(weighted_pd, 4),
            "observed_default_rate": round(sum(row["actual_default"] for row in queue) / n, 4),
            "expected_recovery_baseline": round(total_baseline, 2),
            "expected_recovery_treatment": round(total_treatment_recovery, 2),
            "treatment_cost": round(total_cost, 2),
            "incremental_recovery": round(total_treatment_recovery - total_baseline, 2),
            "net_value": round(total_net, 2),
            "roi_on_cost": round(total_net / total_cost, 2) if total_cost else 0.0,
            "high_priority_accounts": sum(1 for row in queue if row["priority_band"] in {"P1", "P2"}),
            "high_priority_balance": sum(
                row["balance"] for row in queue if row["priority_band"] in {"P1", "P2"}
            ),
            "high_priority_share": round(
                sum(row["balance"] for row in queue if row["priority_band"] in {"P1", "P2"}) / total_balance, 4
            )
            if total_balance
            else 0.0,
        },
        "segments": segment_summaries,
        "treatments": treatment_summaries,
        "priority_bands": priority_bands,
        "delinquency_mix": delinquency_mix,
        "queue": queue,
    }
