"""Beacon Credit Risk — training CLI.

Run from the repository root:
    python ml/train_models.py

Pipeline modules live in ml/beacon_ml/:
    config.py         constants, feature specs, grade bands, default policy
    data.py           dataset loading and feature engineering
    metrics.py        AUC/Gini/KS, ROC, calibration and PSI helpers
    policy_math.py    score scaling, policy mirrors and loan economics
    underwriting.py   champion model, challengers, validation and exports
    behavioural.py    collections scorecard, fairness screen and sample export
    reporting.py      monitoring, governance and metadata documents
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from beacon_ml import run_training
from beacon_ml.config import ARTIFACTS_DIR, RAW_DIR


def main() -> None:
    parser = argparse.ArgumentParser(description="Train the Beacon credit risk models.")
    parser.add_argument("--raw-dir", type=Path, default=RAW_DIR, help="Directory containing raw source data.")
    parser.add_argument("--artifacts-dir", type=Path, default=ARTIFACTS_DIR, help="Where runtime artifacts are written.")
    args = parser.parse_args()

    summary = run_training(raw_dir=args.raw_dir, artifacts_dir=args.artifacts_dir)
    print(f"Saved artifacts to {summary['artifacts_dir']}")
    print("Underwriting holdout:", json.dumps(summary["underwriting_metrics"], indent=2))
    print("WOE challenger:", json.dumps(summary["woe_challenger_metrics"], indent=2))
    print("Behavioural holdout:", json.dumps(summary["behavioural_metrics"], indent=2))
    print(
        f"Score PSI: {summary['psi_score']} | underwriting min AIR: {summary['underwriting_min_air']} | "
        f"behavioural min AIR: {summary['behavioural_min_air']}"
    )
    print("Default-policy decisions on holdout:")
    print(json.dumps(summary["decision_mix"], indent=2))


if __name__ == "__main__":
    main()
