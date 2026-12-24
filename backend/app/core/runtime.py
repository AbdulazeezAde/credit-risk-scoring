"""Artifact loading and in-memory runtime state."""
from __future__ import annotations

import json
from collections import deque
from pathlib import Path
from typing import Any

import lightgbm as lgb

from .collections import build_collections
from .policy import (
    DECISION_LABELS,
    DEFAULT_POLICY,
    PURPOSE_LABELS,
    policy_decision_fast,
)


def _load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


class Runtime:
    """Everything the API needs, loaded once per process at startup."""

    def __init__(self, artifacts_dir: Path) -> None:
        self.artifacts_dir = Path(artifacts_dir)
        self.meta = _load_json(self.artifacts_dir / "meta.json")
        self.underwriting = _load_json(self.artifacts_dir / "underwriting_model.json")
        self.behavioural = _load_json(self.artifacts_dir / "behavioural_model.json")
        self.monitoring = _load_json(self.artifacts_dir / "monitoring.json")
        self.governance = _load_json(self.artifacts_dir / "governance.json")

        self.uw_booster = lgb.Booster(model_file=str(self.artifacts_dir / "underwriting_model.txt"))
        self.bw_booster = lgb.Booster(model_file=str(self.artifacts_dir / "behavioural_model.txt"))

        portfolio = _load_json(self.artifacts_dir / "portfolio.json")
        columns = portfolio["columns"]
        self.portfolio_rows: list[dict[str, Any]] = [dict(zip(columns, row)) for row in portfolio["rows"]]
        self.portfolio_meta = portfolio["meta"]

        collections_raw = _load_json(self.artifacts_dir / "collections.json")
        self.collections = build_collections(collections_raw, self.behavioural)

        # Policy simulation cache: keyed by the lever tuple. Keeps slider calls cheap.
        self.strategy_cache: dict[tuple, dict[str, Any]] = {}

        # Demo audit trail is in-memory only; production would use an event store.
        self.recent_decisions: deque[dict[str, Any]] = deque(maxlen=12)
        self._seed_decision_feed()

    @classmethod
    def load(cls, artifacts_dir: Path) -> "Runtime":
        return cls(Path(artifacts_dir))

    def _seed_decision_feed(self) -> None:
        buckets: dict[str, list[dict[str, Any]]] = {"APPROVE": [], "REFER": [], "DECLINE": []}
        for row in self.portfolio_rows:
            decision = policy_decision_fast(
                row["score"],
                row["lti"],
                row["pti"],
                bool(row["prior_default"]),
                row["credit_history"],
                row["emp_length"],
                DEFAULT_POLICY,
            )
            if len(buckets[decision]) < 4:
                buckets[decision].append(
                    {
                        "id": row["id"],
                        "source": "holdout",
                        "requested_amount": row["loan_amnt"],
                        "purpose": row["purpose"],
                        "purpose_label": PURPOSE_LABELS.get(row["purpose"], row["purpose"]),
                        "score": row["score"],
                        "grade": row["grade"],
                        "pd": row["pd"],
                        "pd_percent": round(row["pd"] * 100, 1),
                        "decision": decision,
                        "decision_label": DECISION_LABELS[decision],
                    }
                )
        if all(buckets.values()):
            order = ["APPROVE", "REFER", "APPROVE", "DECLINE", "REFER", "APPROVE", "DECLINE", "APPROVE"]
            self.recent_decisions.extend(buckets[d].pop(0) for d in order)

    def record_decision(self, result: dict[str, Any]) -> None:
        """Add a live decision to the audit feed shown on the overview."""
        entry = {
            "id": result["decision_id"],
            "source": "live",
            "requested_amount": result["applicant"]["loan_amount"],
            "purpose": result["applicant"]["purpose"],
            "purpose_label": result["applicant"]["purpose_label"],
            "score": result["score"],
            "grade": result["grade"],
            "pd": result["pd"],
            "pd_percent": result["pd_percent"],
            "decision": result["decision"],
            "decision_label": result["decision_label"],
        }
        self.recent_decisions.appendleft(entry)
