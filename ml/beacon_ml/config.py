"""Shared constants and paths for the Beacon model-training pipeline."""
from __future__ import annotations

import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "data" / "raw"
ARTIFACTS_DIR = ROOT / "backend" / "app" / "artifacts"

RANDOM_STATE = 42

# ---------------------------------------------------------------------------
# Scorecard scaling and pricing grid
# ---------------------------------------------------------------------------
SCORE_MIN = 300
SCORE_MAX = 850
BASE_SCORE = 660
PDO = 20
BASE_ODDS = 10.0
FACTOR = PDO / math.log(2)
OFFSET = BASE_SCORE - FACTOR * math.log(BASE_ODDS)

GRADE_BANDS = [
    ("A", 685, 850, 0.109),
    ("B", 660, 684, 0.159),
    ("C", 635, 659, 0.229),
    ("D", 605, 634, 0.299),
    ("E", 300, 604, 0.349),
]
GRADE_APR = {grade: apr for grade, _, _, apr in GRADE_BANDS}

# Must stay aligned with backend/app/core/policy.py DEFAULT_POLICY.
DEFAULT_POLICY = {
    "approve_cutoff": 640,
    "review_floor": 600,
    "max_lti": 0.40,
    "max_pti": 0.20,
    "auto_decline_prior_default": True,
    "hard_lti_cap": 0.60,
    "hard_pti_cap": 0.35,
    "min_credit_history": 2.0,
    "min_employment": 1.0,
    "lgd": 0.65,
    "funding_cost_rate": 0.035,
    "servicing_cost_rate": 0.012,
    "avg_outstanding_factor": 0.54,
    "affordability_pti_cap": 0.20,
    "term_months": 36,
}

AGE_BINS = [0, 24, 29, 34, 39, 200]
AGE_LABELS = ["20-24", "25-29", "30-34", "35-39", "40+"]

# ---------------------------------------------------------------------------
# Underwriting feature specification
# ---------------------------------------------------------------------------
HOME_CODES = {"MORTGAGE": 0, "OTHER": 1, "OWN": 2, "RENT": 3}
INTENT_CODES = {
    "DEBTCONSOLIDATION": 0,
    "EDUCATION": 1,
    "HOMEIMPROVEMENT": 2,
    "MEDICAL": 3,
    "PERSONAL": 4,
    "VENTURE": 5,
}
DEFAULT_CODES = {"N": 0, "Y": 1}

UW_FEATURES = [
    "person_income",
    "person_home_ownership",
    "person_emp_length",
    "loan_intent",
    "loan_amnt",
    "loan_percent_income",
    "cb_person_default_on_file",
    "cb_person_cred_hist_length",
]
UW_CAT_IDX = [1, 3, 6]

FEATURE_LABELS = {
    "person_income": "Annual income",
    "person_home_ownership": "Home ownership",
    "person_emp_length": "Employment tenure",
    "loan_intent": "Loan purpose",
    "loan_amnt": "Requested loan amount",
    "loan_percent_income": "Loan-to-income ratio",
    "cb_person_default_on_file": "Prior default history",
    "cb_person_cred_hist_length": "Credit history length",
}
ADVERSE_TITLES = {
    "person_income": "Income relative to the request",
    "person_home_ownership": "Home ownership status",
    "person_emp_length": "Employment tenure",
    "loan_intent": "Loan purpose risk",
    "loan_amnt": "Requested loan amount",
    "loan_percent_income": "Loan-to-income ratio",
    "cb_person_default_on_file": "Prior default on file",
    "cb_person_cred_hist_length": "Credit history length",
}
FAVORABLE_TITLES = {
    "person_income": "Strong income capacity",
    "person_home_ownership": "Favourable home ownership status",
    "person_emp_length": "Stable employment history",
    "loan_intent": "Lower-risk loan purpose",
    "loan_amnt": "Modest requested loan amount",
    "loan_percent_income": "Conservative loan-to-income ratio",
    "cb_person_default_on_file": "No prior default on file",
    "cb_person_cred_hist_length": "Established credit history",
}

# ---------------------------------------------------------------------------
# Behavioural feature specification
# ---------------------------------------------------------------------------
BEHAVIOURAL_FEATURES = [
    "LIMIT_BAL",
    "util_1",
    "util_avg",
    "pay_0",
    "max_delinq",
    "months_delinq",
    "pay_to_bill_6m",
    "payment_ratio_1",
    "bill_amt1",
    "pay_amt1",
]
BEHAVIOURAL_LABELS = {
    "LIMIT_BAL": "Credit limit",
    "util_1": "Current utilisation",
    "util_avg": "Average utilisation (6m)",
    "pay_0": "Repayment status (most recent)",
    "max_delinq": "Worst delinquency (6m)",
    "months_delinq": "Delinquent months (6m)",
    "pay_to_bill_6m": "Payments-to-bills (6m)",
    "payment_ratio_1": "Last payment-to-bill ratio",
    "bill_amt1": "Current statement balance",
    "pay_amt1": "Last payment amount",
}

# ---------------------------------------------------------------------------
# LightGBM configuration (shared by champion and behavioural models)
# ---------------------------------------------------------------------------
LGB_PARAMS = {
    "objective": "binary",
    "learning_rate": 0.03,
    "num_leaves": 15,
    "min_child_samples": 80,
    "subsample": 0.9,
    "subsample_freq": 1,
    "colsample_bytree": 0.9,
    "reg_lambda": 5.0,
    "random_state": RANDOM_STATE,
    "verbose": -1,
    "deterministic": True,
}

DATASETS = [
    {
        "name": "Credit Risk Dataset (Kaggle)",
        "url": "https://www.kaggle.com/datasets/laotse/credit-risk-dataset",
        "license": "CC0: Public Domain",
        "use": "Underwriting model, strategy lab, fair-lending screen",
    },
    {
        "name": "Default of Credit Card Clients (UCI, ID 350)",
        "url": "https://archive.ics.uci.edu/dataset/350/default+of+credit+card+clients",
        "license": "CC BY 4.0",
        "use": "Behavioural / collections model and queue",
    },
]


def artifact_path(artifacts_dir: Path, name: str) -> Path:
    return Path(artifacts_dir) / name
