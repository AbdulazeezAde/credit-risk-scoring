"""Beacon ML pipeline: modular training, validation and artifact export."""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from .behavioural import train_behavioural
from .config import ARTIFACTS_DIR, RAW_DIR
from .reporting import write_reports
from .underwriting import train_underwriting

__all__ = ["run_training"]


def run_training(
    raw_dir: Path = RAW_DIR,
    artifacts_dir: Path = ARTIFACTS_DIR,
    generated_at: str | None = None,
) -> dict:
    """Train both scorecards and write every runtime artifact.

    Returns a summary dict consumed by the CLI entry point and by tests.
    """
    generated_at = generated_at or datetime.now(timezone.utc).isoformat()
    raw_dir = Path(raw_dir)
    artifacts_dir = Path(artifacts_dir)

    underwriting = train_underwriting(raw_dir, artifacts_dir, generated_at=generated_at)
    behavioural_model, behavioural_metrics = train_behavioural(
        raw_dir, artifacts_dir, generated_at=generated_at
    )
    reports = write_reports(
        artifacts_dir=artifacts_dir,
        uw_model=underwriting["model_doc"],
        bw_model=behavioural_model,
        portfolio_meta=underwriting["portfolio_meta"],
        raw_df=underwriting["df"],
        generated_at=generated_at,
    )
    return {
        "artifacts_dir": artifacts_dir,
        "generated_at": generated_at,
        "underwriting_metrics": underwriting["metrics"],
        "woe_challenger_metrics": underwriting["model_doc"]["challengers"]["woe_logistic"]["metrics"],
        "behavioural_metrics": behavioural_metrics,
        "decision_mix": underwriting["test"]["decision"].value_counts().to_dict(),
        "psi_score": underwriting["model_doc"]["psi"]["score"],
        "underwriting_min_air": underwriting["model_doc"]["fairness"]["min_air"],
        "behavioural_min_air": behavioural_model["fairness"]["min_air"],
        "reports": reports,
    }
