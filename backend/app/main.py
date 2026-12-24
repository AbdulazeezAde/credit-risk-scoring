"""Beacon Credit Risk — FastAPI application.

Serves model inference, policy simulation, experiment design, collections,
monitoring and governance endpoints, and (when SERVE_STATIC=true) the built
React single-page application from the same process.
"""
from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import settings
from .core.collections import SEGMENTS
from .core.decisions import decide
from .core.experiments import sample_size
from .core.overview import build_overview
from .core.policy import (
    AGE_BANDS,
    DECISION_LABELS,
    DEFAULT_POLICY,
    GRADE_BANDS,
    HOME_LABELS,
    POLICY_LEVERS,
    POLICY_VERSION,
    PRODUCT_MAX_LOAN,
    PRODUCT_MIN_LOAN,
    PURPOSE_LABELS,
    preset_policies,
)
from .core.runtime import Runtime
from .core.scoring import score_behavioural
from .core.strategy import simulate
from .schemas import BehaviouralScoreRequest, DecisionRequest, ExperimentRequest, PolicyRequest


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.runtime = Runtime.load(settings.artifacts_dir)
    yield


app = FastAPI(
    title=settings.api_title,
    version=settings.api_version,
    description=(
        "Consumer credit decisioning API: champion PD model with TreeSHAP reason codes, "
        "policy overlays, strategy simulation, collections prioritisation and experiment design. "
        "Models are trained on public benchmark datasets."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_runtime(request: Request) -> Runtime:
    runtime = getattr(request.app.state, "runtime", None)
    if runtime is None:  # pragma: no cover - defensive if lifespan is skipped
        request.app.state.runtime = Runtime.load(settings.artifacts_dir)
        runtime = request.app.state.runtime
    return runtime


@app.get("/api/health", tags=["system"])
def health(request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    return {
        "status": "ok",
        "app": runtime.meta["app_name"],
        "api_version": settings.api_version,
        "underwriting_model": runtime.meta["underwriting_model"],
        "behavioural_model": runtime.meta["behavioural_model"],
        "policy_version": runtime.meta["policy_version"],
        "portfolio_n": len(runtime.portfolio_rows),
        "collections_n": runtime.collections["meta"]["n"],
        "artifacts_generated_at": runtime.meta["generated_at"],
    }


@app.get("/api/meta", tags=["system"])
def meta(request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    return {
        **runtime.meta,
        "api_version": settings.api_version,
        "grade_bands": GRADE_BANDS,
        "policy": {
            "version": POLICY_VERSION,
            "defaults": DEFAULT_POLICY,
            "levers": POLICY_LEVERS,
            "presets": preset_policies(),
        },
        "product": {
            "min_loan": PRODUCT_MIN_LOAN,
            "max_loan": PRODUCT_MAX_LOAN,
            "terms": [24, 36, 48, 60],
            "purposes": [{"id": key, "label": label} for key, label in PURPOSE_LABELS.items()],
            "home_ownership": [{"id": key, "label": label} for key, label in HOME_LABELS.items()],
            "age_bands": AGE_BANDS,
        },
        "decision_labels": DECISION_LABELS,
        "collections_segments": [
            {"id": key, "label": value["label"], "description": value["description"]}
            for key, value in SEGMENTS.items()
        ],
    }


# ---------------------------------------------------------------------------
# Overview
# ---------------------------------------------------------------------------
@app.get("/api/overview", tags=["overview"])
def overview(request: Request) -> dict[str, Any]:
    return build_overview(get_runtime(request))


# ---------------------------------------------------------------------------
# Real-time decisioning
# ---------------------------------------------------------------------------
@app.post("/api/decision", tags=["decisioning"])
def create_decision(payload: DecisionRequest, request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    result = decide(runtime, payload)
    runtime.record_decision(result)
    return result


@app.post("/api/behavioural/score", tags=["decisioning"])
def behavioural_score(payload: BehaviouralScoreRequest, request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    return score_behavioural(runtime, payload)



# Strategy Lab & experiments

@app.post("/api/strategy/simulate", tags=["strategy"])
def strategy_simulate(payload: PolicyRequest, request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    return simulate(runtime, payload.model_dump())


@app.post("/api/experiments/sample-size", tags=["experiments"])
def experiment_sample_size(payload: ExperimentRequest, request: Request) -> dict[str, Any]:
    get_runtime(request)  # ensures artifacts are loaded; calculation is stateless
    try:
        return sample_size(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


# Collections & retention

@app.get("/api/collections", tags=["collections"])
def collections(
    request: Request,
    segment: str | None = Query(default=None, description="Filter by segment id."),
    priority_band: str | None = Query(default=None, description="Filter by priority band (P1–P4)."),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    runtime = get_runtime(request)
    data = runtime.collections
    if segment is not None and segment not in SEGMENTS:
        raise HTTPException(status_code=422, detail=f"Unknown segment '{segment}'.")
    if priority_band is not None and priority_band not in {"P1", "P2", "P3", "P4"}:
        raise HTTPException(status_code=422, detail=f"Unknown priority band '{priority_band}'.")

    rows = data["queue"]
    if segment:
        rows = [row for row in rows if row["segment"] == segment]
    if priority_band:
        rows = [row for row in rows if row["priority_band"] == priority_band]
    filtered_total = len(rows)
    page = rows[offset : offset + limit]
    return {
        "meta": data["meta"],
        "summary": data["summary"],
        "segments": data["segments"],
        "treatments": data["treatments"],
        "priority_bands": data["priority_bands"],
        "delinquency_mix": data["delinquency_mix"],
        "queue": page,
        "queue_meta": {
            "filtered_total": filtered_total,
            "total": len(data["queue"]),
            "limit": limit,
            "offset": offset,
            "segment": segment,
            "priority_band": priority_band,
            "returned": len(page),
        },
    }



# Monitoring, governance & model card

@app.get("/api/monitoring", tags=["monitoring"])
def monitoring(request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    return {
        **runtime.monitoring,
        "decision_feed": list(runtime.recent_decisions),
        "score_range": {"min": runtime.underwriting["score_scaling"]["min"], "max": runtime.underwriting["score_scaling"]["max"]},
    }


@app.get("/api/governance", tags=["governance"])
def governance(request: Request) -> dict[str, Any]:
    return get_runtime(request).governance


@app.get("/api/model-card", tags=["governance"])
def model_card(request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    governance_doc = runtime.governance
    return {
        "generated_at": governance_doc["generated_at"],
        "model_card": governance_doc["model_card"],
        "fairness": governance_doc["fairness"],
        "policy": governance_doc["policy"],
        "reason_codes": governance_doc["reason_codes"],
        "underwriting_metrics": runtime.underwriting["metrics"],
        "underwriting_calibration": runtime.underwriting["calibration"],
        "underwriting_feature_importance": runtime.underwriting["feature_importance"],
        "challengers": runtime.underwriting["challengers"]["comparison"],
        "score_scaling": runtime.underwriting["score_scaling"],
        "platt": runtime.underwriting["platt"],
    }



# Static SPA (single-service deployment on Render)

def _mount_spa(application: FastAPI, static_dir: Path) -> None:
    index = static_dir / "index.html"
    assets = static_dir / "assets"
    if assets.is_dir():
        application.mount("/assets", StaticFiles(directory=str(assets)), name="assets")

    @application.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        if full_path:
            candidate = (static_dir / full_path).resolve()
            try:
                candidate.relative_to(static_dir.resolve())
            except ValueError:
                candidate = None
            if candidate is not None and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(index)


if settings.serve_static:
    static_path = settings.static_dir
    if (static_path / "index.html").exists():
        _mount_spa(app, static_path)
