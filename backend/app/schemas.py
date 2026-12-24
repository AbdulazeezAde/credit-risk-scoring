from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Purpose = Literal["DEBTCONSOLIDATION", "EDUCATION", "HOMEIMPROVEMENT", "MEDICAL", "PERSONAL", "VENTURE"]
HomeOwnership = Literal["RENT", "OWN", "MORTGAGE", "OTHER"]
AgeBand = Literal["20-24", "25-29", "30-34", "35-39", "40+"]


class DecisionRequest(BaseModel):
    """Application payload for a real-time underwriting decision."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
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
        },
    )

    purpose: Purpose = Field(description="Loan purpose (model input).")
    loan_amount: float = Field(ge=500, le=35_000, description="Requested principal in USD (500–35,000).")
    term_months: Literal[24, 36, 48, 60] = Field(default=36, description="Loan term in months.")
    annual_income: float = Field(ge=4_000, le=6_000_000, description="Gross annual income in USD.")
    employment_length: float | None = Field(
        default=None, ge=0, le=60, description="Years with current employer. Null means not provided."
    )
    home_ownership: HomeOwnership = Field(description="Home ownership status (model input).")
    credit_history_years: float = Field(ge=0, le=50, description="Length of credit history in years.")
    prior_default: bool = Field(default=False, description="Prior default on file (model input and policy overlay).")
    age_band: AgeBand | None = Field(
        default=None,
        description="Optional age band. NEVER used by the model; captured for fair-lending monitoring only.",
    )


class PolicyRequest(BaseModel):
    """Levers exposed in the Strategy Lab. Hard caps and economics stay fixed."""

    model_config = ConfigDict(extra="forbid")
    approve_cutoff: int = Field(default=640, ge=560, le=720, description="Minimum score for auto-approval.")
    review_floor: int = Field(default=600, ge=520, le=700, description="Scores below this floor are declined.")
    max_lti: float = Field(default=0.40, ge=0.30, le=0.60, description="Auto-approval loan-to-income overlay.")
    max_pti: float = Field(default=0.20, ge=0.10, le=0.35, description="Auto-approval payment-to-income overlay.")
    auto_decline_prior_default: bool = Field(
        default=True, description="If true, a prior default is not eligible for auto-approval."
    )

    @model_validator(mode="after")
    def _check_band(self) -> "PolicyRequest":
        if self.review_floor > self.approve_cutoff:
            raise ValueError("review_floor must be less than or equal to approve_cutoff")
        return self


class ExperimentRequest(BaseModel):
    """Two-proportion sample-size calculator for a challenger policy test."""

    model_config = ConfigDict(extra="forbid")
    baseline_rate: float = Field(ge=0.001, le=0.999, description="Baseline conversion rate (e.g. approval rate).")
    mde_relative: float = Field(default=0.05, ge=0.005, le=1.0, description="Relative lift to detect (e.g. 0.05 = +5%).")
    alpha: float = Field(default=0.05, ge=0.001, le=0.2, description="Two-sided significance level.")
    power: float = Field(default=0.80, ge=0.5, le=0.999, description="Statistical power (1 − β).")
    daily_traffic: int = Field(default=1500, ge=1, le=10_000_000, description="Eligible applications per day across all arms.")
    variants: int = Field(default=2, ge=2, le=4, description="Number of experiment arms (control + challengers).")


class BehaviouralScoreRequest(BaseModel):
    """Optional ad-hoc behavioural scoring payload (not used by the main UI)."""

    limit_bal: float = Field(gt=0)
    utilization: float = Field(ge=0, le=2)
    avg_utilization: float = Field(ge=0, le=2)
    pay_0: int = Field(ge=-2, le=8)
    max_delinquency: int = Field(ge=0, le=8)
    delinquent_months: int = Field(ge=0, le=6)
    pay_to_bill_6m: float = Field(ge=0, le=2)
    payment_ratio_1: float = Field(ge=0, le=2)
    bill_amount_1: float = Field(ge=0)
    pay_amount_1: float = Field(ge=0)
