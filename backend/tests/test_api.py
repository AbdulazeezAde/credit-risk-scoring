"""API contract and behaviour tests for the Beacon Credit Risk service.

Run from the repository root:  pytest backend/tests -q
"""
from __future__ import annotations

import math

import pytest

# Common application payloads ------------------------------------------------
PRIME = {
    "purpose": "PERSONAL",
    "loan_amount": 12000,
    "term_months": 36,
    "annual_income": 72000,
    "employment_length": 4.0,
    "home_ownership": "MORTGAGE",
    "credit_history_years": 6,
    "prior_default": False,
    "age_band": "30-34",
}

PRIOR_DEFAULT = {
    "purpose": "PERSONAL",
    "loan_amount": 9000,
    "term_months": 36,
    "annual_income": 60000,
    "employment_length": 5.0,
    "home_ownership": "OWN",
    "credit_history_years": 8,
    "prior_default": True,
    "age_band": "35-39",
}

THIN_FILE = {
    "purpose": "EDUCATION",
    "loan_amount": 8000,
    "term_months": 36,
    "annual_income": 38000,
    "employment_length": 0.5,
    "home_ownership": "RENT",
    "credit_history_years": 1,
    "prior_default": False,
    "age_band": "20-24",
}

HARD_DECLINE = {
    "purpose": "VENTURE",
    "loan_amount": 34000,
    "term_months": 60,
    "annual_income": 20000,
    "employment_length": 0.2,
    "home_ownership": "RENT",
    "credit_history_years": 0,
    "prior_default": True,
    "age_band": "20-24",
}

BASELINE = {
    "approve_cutoff": 640,
    "review_floor": 600,
    "max_lti": 0.40,
    "max_pti": 0.20,
    "auto_decline_prior_default": True,
}

GROWTH = {
    "approve_cutoff": 620,
    "review_floor": 580,
    "max_lti": 0.50,
    "max_pti": 0.25,
    "auto_decline_prior_default": False,
}

CONSERVATIVE = {
    "approve_cutoff": 660,
    "review_floor": 620,
    "max_lti": 0.35,
    "max_pti": 0.18,
    "auto_decline_prior_default": True,
}


# ---------------------------------------------------------------------------
# System / overview
# ---------------------------------------------------------------------------
def test_health(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["policy_version"] == "POL-2026.1"
    assert body["portfolio_n"] == 6517
    assert body["collections_n"] == 1300
    assert "underwriting_model" in body and "version" in body["underwriting_model"]


def test_meta_exposes_product_and_presets(client):
    body = client.get("/api/meta").json()
    assert body["score_min"] == 300 and body["score_max"] == 850
    assert body["policy"]["version"] == "POL-2026.1"
    assert [preset["id"] for preset in body["policy"]["presets"]] == ["growth", "balanced", "conservative"]
    assert set(body["product"]["terms"]) == {24, 36, 48, 60}
    assert len(body["policy"]["levers"]) == 5
    assert len(body["grade_bands"]) == 5


def test_overview_shape_and_headline(client):
    body = client.get("/api/overview").json()
    headline = body["headline"]
    assert headline["portfolio_accounts"] == 6517
    assert 0.50 < headline["approval_rate"] < 0.55
    assert headline["expected_profit"] > 0
    assert sum(item["accounts"] for item in body["decision_mix"]) == 6517
    assert sum(item["accounts"] for item in body["grade_mix"]) == 6517
    assert len(body["frontier"]) >= 20
    cutoffs = [point["cutoff"] for point in body["frontier"]]
    assert cutoffs == sorted(cutoffs)
    assert body["fairness"]["four_fifths_pass"] is True
    assert len(body["recent_decisions"]) >= 8
    assert body["models"]["underwriting"]["auc"] > 0.85
    assert body["data_note"]


# ---------------------------------------------------------------------------
# Real-time decisions
# ---------------------------------------------------------------------------
def test_prime_application_is_approved(client):
    response = client.post("/api/decision", json=PRIME)
    assert response.status_code == 200
    body = response.json()

    assert body["decision"] == "APPROVE"
    assert body["score"] == 705 and body["grade"] == "A"
    assert 0 < body["pd"] < 0.05
    assert body["pricing"]["apr"] == pytest.approx(0.109)
    assert body["pricing"]["term_months"] == 36
    assert body["offer"]["approved_amount"] == 12000
    assert body["offer"]["requested_amount"] == 12000
    assert body["offer"]["is_indicative"] is False

    # Standard amortisation at 10.9% over 36 months on $12,000.
    rate = 0.109 / 12
    expected_payment = 12000 * rate / (1 - (1 + rate) ** -36)
    assert body["pricing"]["monthly_payment"] == pytest.approx(expected_payment, abs=0.02)

    # Affordability
    aff = body["affordability"]
    assert aff["loan_to_income"] == pytest.approx(12000 / 72000, abs=1e-4)
    assert aff["payment_to_income"] == pytest.approx(expected_payment / 6000, abs=1e-3)
    assert aff["stressed_apr"] == pytest.approx(0.139)
    assert aff["stressed_monthly_payment"] > aff["monthly_payment"]

    # Every trace rule is present and passing
    trace = {rule["id"]: rule for rule in body["decision_trace"]}
    assert len(trace) == 8
    assert all(rule["status"] == "pass" for rule in trace.values())

    # Additive explanation contract: favourable drivers add score points,
    # adverse drivers subtract them. Impacts must reconcile with SHAP log-odds.
    reasons = body["reason_codes"]
    assert len(reasons["positive"]) > 0
    assert all(item["direction"] == "favorable" for item in reasons["positive"])
    assert all(item["impact_points"] > 0 for item in reasons["positive"])
    assert all(item["impact_points"] < 0 for item in reasons["adverse"])
    factor = 20 / math.log(2)
    for item in reasons["positive"] + reasons["adverse"]:
        assert item["impact_logodds"] == pytest.approx(item["shap_logodds"] * 1.289122, abs=0.002)
        assert item["impact_points"] == pytest.approx(-factor * item["impact_logodds"], abs=0.1)
    assert len(reasons["adverse"]) <= 4 and len(reasons["positive"]) <= 3

    # Economics identity
    econ = body["economics"]
    assert econ["expected_profit"] == pytest.approx(
        econ["interest_income"] - econ["funding_cost"] - econ["servicing_cost"] - econ["expected_loss"],
        abs=0.02,
    )
    assert econ["expected_loss"] == pytest.approx(body["pd"] * 0.65 * econ["basis_amount"], abs=0.02)

    # Age band is monitoring-only
    assert body["monitoring"]["age_band"] == "30-34"
    assert body["monitoring"]["age_band_used_in_model"] is False


def test_prior_default_routes_to_review(client):
    body = client.post("/api/decision", json=PRIOR_DEFAULT).json()
    assert body["decision"] == "REFER"
    assert body["score"] >= 640
    trace = {rule["rule"]: rule["status"] for rule in body["decision_trace"]}
    assert trace["Prior default overlay"] == "refer"
    assert body["offer"]["is_indicative"] is True
    assert body["offer"]["recommended_amount"] > 0
    assert body["pricing"]["monthly_payment_on_recommended"] > 0


def test_thin_file_refers_on_tenure_overlays(client):
    body = client.post("/api/decision", json=THIN_FILE).json()
    assert body["decision"] == "REFER"
    trace = {rule["rule"]: rule["status"] for rule in body["decision_trace"]}
    assert trace["Minimum credit history"] == "refer"
    assert trace["Minimum employment tenure"] == "refer"


def test_hard_caps_and_low_score_decline(client):
    body = client.post("/api/decision", json=HARD_DECLINE).json()
    assert body["decision"] == "DECLINE"
    trace = {rule["rule"]: rule["status"] for rule in body["decision_trace"]}
    assert trace["Hard affordability caps"] == "fail"
    assert trace["Score above decline floor"] == "fail"
    assert body["offer"]["approved_amount"] == 0
    assert len(body["reason_codes"]["adverse"]) > 0
    assert all(item["direction"] == "adverse" for item in body["reason_codes"]["adverse"])


def test_missing_employment_is_accepted(client):
    payload = {**PRIME, "employment_length": None, "purpose": "DEBTCONSOLIDATION"}
    response = client.post("/api/decision", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert 300 <= body["score"] <= 850
    assert 0 < body["pd"] < 1


def test_decision_feed_records_live_decision(client):
    payload = {**PRIME, "loan_amount": 15000, "purpose": "HOMEIMPROVEMENT"}
    result = client.post("/api/decision", json=payload).json()
    overview = client.get("/api/overview").json()
    first = overview["recent_decisions"][0]
    assert first["source"] == "live"
    assert first["id"] == result["decision_id"]
    assert first["score"] == result["score"]
    assert first["decision"] == result["decision"]


@pytest.mark.parametrize(
    "mutate",
    [
        lambda p: {**p, "purpose": "CRYPTO"},
        lambda p: {**p, "loan_amount": 100},
        lambda p: {**p, "loan_amount": 999999},
        lambda p: {**p, "annual_income": 0},
        lambda p: {**p, "term_months": 12},
        lambda p: {**p, "age_band": "18-19"},
        lambda p: {**p, "unexpected_field": True},
    ],
)
def test_decision_validation_rejects_bad_payloads(client, mutate):
    response = client.post("/api/decision", json=mutate(PRIME))
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# Strategy Lab
# ---------------------------------------------------------------------------
def test_baseline_simulation_matches_overview(client):
    body = client.post("/api/strategy/simulate", json=BASELINE).json()
    overview = client.get("/api/overview").json()["headline"]

    metrics = body["metrics"]
    assert body["baseline_metrics"] == metrics  # levers equal baseline
    assert metrics["approved_accounts"] == overview["approved_accounts"]
    assert metrics["expected_profit"] == pytest.approx(overview["expected_profit"], abs=0.02)
    assert metrics["actual_default_rate"] == pytest.approx(overview["actual_default_rate"], abs=1e-6)
    assert metrics["approval_rate"] + metrics["review_rate"] + metrics["decline_rate"] == pytest.approx(1.0, abs=1e-6)
    assert sum(row["accounts"] for row in body["by_grade"]) == 6517
    assert sum(row["accounts"] for row in body["by_purpose"]) == 6517
    assert len(body["frontier"]) >= 20


def test_growth_and_conservative_presets_move_in_expected_directions(client):
    baseline = client.post("/api/strategy/simulate", json=BASELINE).json()["metrics"]
    growth = client.post("/api/strategy/simulate", json=GROWTH).json()
    conservative = client.post("/api/strategy/simulate", json=CONSERVATIVE).json()

    g = growth["metrics"]
    assert g["approval_rate"] > baseline["approval_rate"]
    assert g["actual_default_rate"] > baseline["actual_default_rate"]
    assert g["expected_profit"] < baseline["expected_profit"]
    assert growth["baseline_metrics"] == baseline
    assert growth["policy"]["approve_cutoff"] == 620

    c = conservative["metrics"]
    assert c["approval_rate"] < baseline["approval_rate"]
    assert c["actual_default_rate"] < baseline["actual_default_rate"]
    assert c["weighted_pd"] < baseline["weighted_pd"]
    assert conservative["baseline_metrics"] == baseline


def test_simulation_caches_identical_lever_requests(client):
    first = client.post("/api/strategy/simulate", json=GROWTH)
    second = client.post("/api/strategy/simulate", json=GROWTH)
    assert first.status_code == second.status_code == 200
    assert first.json()["metrics"] == second.json()["metrics"]


def test_simulation_validation(client):
    bad_band = client.post("/api/strategy/simulate", json={**GROWTH, "review_floor": 700, "approve_cutoff": 600})
    assert bad_band.status_code == 422
    bad_cutoff = client.post("/api/strategy/simulate", json={**GROWTH, "approve_cutoff": 100})
    assert bad_cutoff.status_code == 422
    extra = client.post("/api/strategy/simulate", json={**GROWTH, "lgd": 0.1})
    assert extra.status_code == 422


# ---------------------------------------------------------------------------
# Experiment design
# ---------------------------------------------------------------------------
def test_sample_size_matches_known_calculation(client):
    payload = {
        "baseline_rate": 0.531,
        "mde_relative": 0.05,
        "alpha": 0.05,
        "power": 0.80,
        "daily_traffic": 1500,
        "variants": 2,
    }
    body = client.post("/api/experiments/sample-size", json=payload).json()
    assert body["sample_per_arm"] == 5523
    assert body["total_sample"] == 11046
    assert body["duration_days"] == 8
    assert body["design"]["bonferroni_adjusted"] is False
    assert len(body["mde_curve"]) >= 5
    assert len(body["guidance"]) >= 3
    # Smaller MDE requires a larger sample.
    curve = {row["relative_mde_pct"]: row["sample_per_arm"] for row in body["mde_curve"]}
    assert curve[2] > curve[10] > curve[20]


def test_sample_size_bonferroni_for_multiple_challengers(client):
    base = {"baseline_rate": 0.50, "mde_relative": 0.05, "alpha": 0.05, "power": 0.8, "daily_traffic": 1500}
    two = client.post("/api/experiments/sample-size", json={**base, "variants": 2}).json()
    four = client.post("/api/experiments/sample-size", json={**base, "variants": 4}).json()
    assert two["design"]["bonferroni_adjusted"] is False
    assert four["design"]["bonferroni_adjusted"] is True
    assert four["design"]["adjusted_alpha"] == pytest.approx(0.05 / 3, abs=1e-6)
    assert four["sample_per_arm"] > two["sample_per_arm"]
    assert four["total_sample"] == four["sample_per_arm"] * 4


@pytest.mark.parametrize(
    "mutate",
    [
        lambda p: {**p, "baseline_rate": 0.98, "mde_relative": 0.10},  # lifted rate > 100%
        lambda p: {**p, "alpha": 0.5},
        lambda p: {**p, "power": 0.2},
        lambda p: {**p, "variants": 5},
        lambda p: {**p, "daily_traffic": 0},
        lambda p: {**p, "baseline_rate": 1.0},
    ],
)
def test_sample_size_validation(client, mutate):
    payload = {
        "baseline_rate": 0.5,
        "mde_relative": 0.05,
        "alpha": 0.05,
        "power": 0.8,
        "daily_traffic": 1500,
        "variants": 2,
    }
    response = client.post("/api/experiments/sample-size", json=mutate(payload))
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# Collections
# ---------------------------------------------------------------------------
def test_collections_summary_and_queue(client):
    body = client.get("/api/collections?limit=25").json()
    summary = body["summary"]
    assert summary["accounts"] == 1300
    assert summary["total_balance"] > 0
    assert summary["high_priority_accounts"] <= summary["accounts"]
    assert 0 < summary["weighted_pd"] < 1
    assert len(body["queue"]) == 25
    assert body["queue_meta"] == {
        "filtered_total": 1300,
        "total": 1300,
        "limit": 25,
        "offset": 0,
        "segment": None,
        "priority_band": None,
        "returned": 25,
    }
    ranks = [row["rank"] for row in body["queue"]]
    assert ranks == sorted(ranks)
    # Priority score ordering should be non-increasing across bands.
    bands = ["P1", "P2", "P3", "P4"]
    band_indices = [bands.index(row["priority_band"]) for row in body["queue"]]
    assert band_indices == sorted(band_indices)
    assert sum(seg["accounts"] for seg in body["segments"]) == 1300
    assert sum(band["accounts"] for band in body["priority_bands"]) == 1300


def test_collections_pagination_has_no_overlap(client):
    first = client.get("/api/collections?limit=10&offset=0").json()["queue"]
    second = client.get("/api/collections?limit=10&offset=10").json()["queue"]
    assert len(first) == len(second) == 10
    assert {row["id"] for row in first}.isdisjoint({row["id"] for row in second})
    assert second[0]["rank"] == 11


def test_collections_filters(client):
    segment = client.get("/api/collections?segment=recovery&limit=500").json()
    assert segment["queue_meta"]["filtered_total"] > 0
    assert all(row["segment"] == "recovery" for row in segment["queue"])

    priority = client.get("/api/collections?priority_band=P1&limit=500").json()
    assert priority["queue_meta"]["filtered_total"] > 0
    assert all(row["priority_band"] == "P1" for row in priority["queue"])

    combined = client.get("/api/collections?segment=recovery&priority_band=P1&limit=500").json()
    assert all(row["segment"] == "recovery" and row["priority_band"] == "P1" for row in combined["queue"])


def test_collections_rejects_unknown_filters(client):
    assert client.get("/api/collections?segment=nope").status_code == 422
    assert client.get("/api/collections?priority_band=P9").status_code == 422
    assert client.get("/api/collections?limit=0").status_code == 422
    assert client.get("/api/collections?limit=501").status_code == 422
    assert client.get("/api/collections?offset=-1").status_code == 422


# ---------------------------------------------------------------------------
# Behavioural scoring
# ---------------------------------------------------------------------------
def test_behavioural_score(client):
    payload = {
        "limit_bal": 50000,
        "utilization": 0.45,
        "avg_utilization": 0.42,
        "pay_0": 0,
        "max_delinquency": 0,
        "delinquent_months": 0,
        "pay_to_bill_6m": 0.07,
        "payment_ratio_1": 0.08,
        "bill_amount_1": 42000,
        "pay_amount_1": 3000,
    }
    body = client.post("/api/behavioural/score", json=payload).json()
    assert 300 <= body["score"] <= 850
    assert 0 < body["pd"] < 1
    assert body["score_band"] in {"Low", "Moderate", "Elevated", "High"}
    assert len(body["drivers"]) == 5
    assert all(math.isfinite(driver["shap_logodds"]) for driver in body["drivers"])
    assert body["model"]["version"]


def test_behavioural_score_worsens_with_delinquency(client):
    payload = {
        "limit_bal": 50000,
        "utilization": 0.45,
        "avg_utilization": 0.42,
        "pay_0": 0,
        "max_delinquency": 0,
        "delinquent_months": 0,
        "pay_to_bill_6m": 0.07,
        "payment_ratio_1": 0.08,
        "bill_amount_1": 42000,
        "pay_amount_1": 3000,
    }
    clean = client.post("/api/behavioural/score", json=payload).json()
    delinquent = client.post(
        "/api/behavioural/score",
        json={**payload, "pay_0": 3, "max_delinquency": 3, "delinquent_months": 3, "payment_ratio_1": 0.01},
    ).json()
    assert delinquent["pd"] > clean["pd"]
    assert delinquent["score"] < clean["score"]


def test_behavioural_validation(client):
    assert client.post("/api/behavioural/score", json={"limit_bal": 1000}).status_code == 422
    response = client.post(
        "/api/behavioural/score",
        json={
            "limit_bal": 1000,
            "utilization": 5,
            "avg_utilization": 0.2,
            "pay_0": 0,
            "max_delinquency": 0,
            "delinquent_months": 0,
            "pay_to_bill_6m": 0.1,
            "payment_ratio_1": 0.1,
            "bill_amount_1": 100,
            "pay_amount_1": 10,
        },
    )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# Monitoring, governance, model card
# ---------------------------------------------------------------------------
def test_monitoring_pack(client):
    body = client.get("/api/monitoring").json()
    uw = body["underwriting"]
    bw = body["behavioural"]
    assert body["holdout_n"] == 6517
    assert uw["metrics"]["auc"] == pytest.approx(0.9011, abs=0.001)
    assert bw["metrics"]["auc"] == pytest.approx(0.7813, abs=0.001)
    assert len(uw["roc"]) > 20
    assert len(uw["calibration"]) == 10
    assert uw["calibration"][0]["decile"] == 1
    assert len(uw["feature_importance"]) == 8
    assert uw["psi"]["score"] < 0.1
    assert len(uw["score_distribution"]["bins"]) > 10
    assert uw["fairness"]["four_fifths_pass"] is True
    assert bw["fairness"]["four_fifths_pass"] is True
    assert bw["fairness"]["min_air"] == pytest.approx(0.897, abs=0.01)
    assert len(body["challengers"]) >= 2
    assert all("status" in check for check in body["checks"])
    assert "decision_feed" in body and "score_range" in body
    assert body["score_range"] == {"min": 300, "max": 850}


def test_governance_pack(client):
    body = client.get("/api/governance").json()
    card = body["model_card"]
    assert card["version"] and card["owner"]
    assert len(card["intended_use"]) >= 2 and len(card["out_of_scope"]) >= 2
    assert len(card["features"]) == 8
    assert "Age" in " ".join(card["excluded_attributes"])
    assert set(card["not_used_from_source"]) == {"loan_grade", "loan_int_rate"}
    assert card["training_data"]["rows"] == 32581
    assert card["behavioural_model"]["metrics"]["auc"] > 0.7
    assert body["fairness"]["underwriting"]["four_fifths_pass"] is True
    assert body["fairness"]["behavioural"]["four_fifths_pass"] is True
    assert len(body["fairness"]["methodology"]) >= 3
    assert len(body["data_quality"]) >= 5
    assert all("status" in row for row in body["data_quality"])
    assert len(body["reason_codes"]) == 8
    assert len(body["policy"]["grade_bands"]) == 5


def test_model_card_endpoint(client):
    body = client.get("/api/model-card").json()
    assert body["platt"]["a"] > 0
    assert body["score_scaling"]["min"] == 300 and body["score_scaling"]["max"] == 850
    assert len(body["underwriting_calibration"]) == 10
    assert len(body["underwriting_feature_importance"]) == 8
    assert len(body["challengers"]) >= 2
    assert body["underwriting_metrics"]["auc"] > 0.85


def test_unknown_api_route_is_404_json(client):
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}
