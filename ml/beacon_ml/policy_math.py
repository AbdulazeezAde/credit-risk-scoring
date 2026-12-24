"""Training-side mirrors of the backend score, policy and unit-economics rules.

These helpers are intentionally dependency-free so the training script can
validate the baseline policy on the holdout without importing FastAPI.
Keep policy_decisions in sync with backend/app/core/policy.py.
"""
from __future__ import annotations

import math

import numpy as np

from .config import FACTOR, OFFSET


def score_from_logit(logit):
    return OFFSET - FACTOR * np.asarray(logit)


def pd_at_score(score: float) -> float:
    logit = (OFFSET - score) / FACTOR
    return 1.0 / (1.0 + math.exp(-logit))


def grade_for_scores(scores) -> np.ndarray:
    scores = np.asarray(scores)
    return np.select(
        [scores >= 685, scores >= 660, scores >= 635, scores >= 605],
        ["A", "B", "C", "D"],
        default="E",
    )


def annual_to_monthly_payment(principal, apr, months: int = 36):
    principal = np.asarray(principal, dtype=float)
    apr = np.asarray(apr, dtype=float)
    rate = apr / 12.0
    return principal * rate / (1.0 - (1.0 + rate) ** (-months))


def policy_decisions(score, lti, pti, prior_default, credit_history, employment, policy: dict) -> np.ndarray:
    """Vectorised mirror of backend/app/core/policy.py policy_decision_fast."""
    score = np.asarray(score)
    lti = np.asarray(lti)
    pti = np.asarray(pti)
    prior_default = np.asarray(prior_default).astype(bool)
    credit_history = np.asarray(credit_history)
    employment = np.asarray(employment, dtype=float)

    hard_fail = (
        (lti > policy["hard_lti_cap"])
        | (pti > policy["hard_pti_cap"])
        | (score < policy["review_floor"])
    )
    overlay_fail = (
        (score < policy["approve_cutoff"])
        | (lti > policy["max_lti"])
        | (pti > policy["max_pti"])
        | (prior_default & bool(policy["auto_decline_prior_default"]))
        | (credit_history < policy["min_credit_history"])
        | np.isnan(employment)
        | (employment < policy["min_employment"])
    )
    return np.where(hard_fail, "DECLINE", np.where(overlay_fail, "REFER", "APPROVE"))


def loan_economics(principal, apr, pd_, policy: dict):
    """Return interest, funding, servicing, expected loss and expected profit arrays."""
    principal = np.asarray(principal, dtype=float)
    apr = np.asarray(apr, dtype=float)
    pd_ = np.asarray(pd_, dtype=float)
    factor = policy["avg_outstanding_factor"]
    interest = apr * factor * principal
    funding = policy["funding_cost_rate"] * factor * principal
    servicing = policy["servicing_cost_rate"] * principal
    expected_loss = pd_ * policy["lgd"] * principal
    profit = interest - funding - servicing - expected_loss
    return interest, funding, servicing, expected_loss, profit
