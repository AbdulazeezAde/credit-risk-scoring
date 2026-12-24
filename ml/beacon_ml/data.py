"""Dataset loading and feature engineering for both scorecards."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from .config import (
    AGE_BINS,
    AGE_LABELS,
    BEHAVIOURAL_FEATURES,
    DEFAULT_CODES,
    HOME_CODES,
    INTENT_CODES,
    RAW_DIR,
    UW_FEATURES,
)


def load_underwriting_frame(raw_dir: Path = RAW_DIR) -> pd.DataFrame:
    """Load the Kaggle Credit Risk Dataset and add encodings used by the model."""
    df = pd.read_csv(Path(raw_dir) / "credit_risk_dataset.csv")
    df["age_band"] = pd.cut(df["person_age"], bins=AGE_BINS, labels=AGE_LABELS).astype(str)
    df["home_code"] = df["person_home_ownership"].map(HOME_CODES)
    df["intent_code"] = df["loan_intent"].map(INTENT_CODES)
    df["default_code"] = df["cb_person_default_on_file"].map(DEFAULT_CODES)
    df["lti_exact"] = df["loan_amnt"] / df["person_income"]
    return df


def underwriting_matrix(df: pd.DataFrame) -> pd.DataFrame:
    """Numeric model matrix in exactly the order expected by LightGBM and the API."""
    matrix = pd.DataFrame(
        {
            "person_income": df["person_income"].astype(float),
            "person_home_ownership": df["home_code"].astype(int),
            "person_emp_length": df["person_emp_length"].astype(float),  # NaN is intentional
            "loan_intent": df["intent_code"].astype(int),
            "loan_amnt": df["loan_amnt"].astype(float),
            "loan_percent_income": df["loan_percent_income"].astype(float),
            "cb_person_default_on_file": df["default_code"].astype(int),
            "cb_person_cred_hist_length": df["cb_person_cred_hist_length"].astype(float),
        }
    )
    assert list(matrix.columns) == UW_FEATURES
    return matrix


def load_uci(raw_dir: Path = RAW_DIR) -> pd.DataFrame:
    """Load UCI Default of Credit Card Clients and derive behavioural features.

    Protected attributes (SEX, EDUCATION, MARRIAGE, AGE) are retained in the
    frame only for holdout monitoring, never for the model matrix.
    """
    path = Path(raw_dir) / "uci" / "default of credit card clients.xls"
    frame = pd.read_excel(path, header=1)
    frame = frame.rename(columns={"default payment next month": "y"})

    pay_cols = ["PAY_0", "PAY_2", "PAY_3", "PAY_4", "PAY_5", "PAY_6"]
    bill_cols = [f"BILL_AMT{i}" for i in range(1, 7)]
    pay_amt_cols = [f"PAY_AMT{i}" for i in range(1, 7)]

    frame["util_1"] = (frame["BILL_AMT1"] / frame["LIMIT_BAL"]).clip(-0.5, 2)
    frame["util_avg"] = (frame[bill_cols].clip(lower=0).mean(axis=1) / frame["LIMIT_BAL"]).clip(0, 2)
    frame["pay_0"] = frame["PAY_0"].clip(-2, 8)
    frame["max_delinq"] = frame[pay_cols].max(axis=1).clip(0, 8)
    frame["months_delinq"] = (frame[pay_cols] >= 1).sum(axis=1)
    frame["pay_to_bill_6m"] = (
        frame[pay_amt_cols].sum(axis=1)
        / frame[bill_cols].clip(lower=0).sum(axis=1).clip(lower=1)
    ).clip(0, 2)
    frame["payment_ratio_1"] = (frame["PAY_AMT1"] / frame["BILL_AMT2"].clip(lower=1)).clip(0, 2)
    frame["bill_amt1"] = frame["BILL_AMT1"].clip(lower=0)
    frame["pay_amt1"] = frame["PAY_AMT1"].clip(lower=0)
    return frame


def behavioural_matrix(frame: pd.DataFrame) -> pd.DataFrame:
    matrix = frame[BEHAVIOURAL_FEATURES].astype(float)
    assert list(matrix.columns) == BEHAVIOURAL_FEATURES
    return matrix
