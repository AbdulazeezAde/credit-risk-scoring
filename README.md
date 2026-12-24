# Beacon — Consumer Credit Decisioning Platform

**A portfolio-grade credit risk project for a fictional bank: calibrated PD models, a policy layer that respects affordability, a profit frontier, explainable decisions, a collections queue and a governance pack — all behind one FastAPI service and a polished React dashboard.**

`FastAPI` · `LightGBM` · `TreeSHAP` · `scikit-learn` · `React 18` · `TypeScript` · `Tailwind CSS` · `Recharts` · `Docker` · `GitHub Actions`

> **Transparency first.** Beacon is built on public benchmark datasets, not a live bank book. The underwriting dataset is simulated; economic, recovery and treatment assumptions are illustrative. Nothing here is a legal fair-lending opinion or a production credit model. The UI and repo say so wherever it matters.

---

## What this project demonstrates

| Job scope | How Beacon covers it |
| --- | --- |
| **Credit scoring** | LightGBM champion + Platt calibration, 300–850 scorecard scaling, WOE logistic challenger, raw logistic baseline |
| **Affordability** | Loan-to-income and payment-to-income overlays, hard caps, +3 pp stressed APR, revised offer sizing for referrals |
| **Behavioural models** | Separate next-month default model on UCI credit-card behaviour; drives collections and retention treatment |
| **Real-time decisioning** | `POST /api/decision` returns score, PD, grade, APR, offer, affordability, unit economics, reason codes, policy trace and audit ID |
| **Experiment design** | Sample-size planner for two-proportion tests, Bonferroni correction for multiple challengers, MDE sensitivity curve and test hygiene guidance |
| **Policy & pricing** | Editable cutoffs, review floor, LTI/PTI overlays and prior-default treatment; grade APR grid; expected profit formula |
| **Explainability** | Exact TreeSHAP (`pred_contrib=True`) contributions converted to additive score-point impacts and a customer-facing reason-code library |
| **Data quality, compliance & ethics** | Excluded protected attributes, leakage guard, fairness screens (four-fifths rule), model card, data-quality checks, controls and limitations |
| **Collections & retention** | Behavioural segments, priority score and bands P1–P4, treatment assignment with cost/uplift, filtered and paginated contact queue |
| **Monitoring** | ROC, calibration by decile, score distribution, feature importance, PSI, fairness tables, champion/challenger comparison, live health checks |
| **Deployment** | Single free Render Docker service (FastAPI serves built SPA); optional Vercel frontend split; GitHub Actions CI/CD |

---

## The product

Open the app and you get a bank-style workspace with six pages:

| Page | What you can do |
| --- | --- |
| **Decision Studio** | Edit an application (or pick a preset: prime, thin file, stretched affordability, prior default, high-risk venture), run real inference, inspect score, PD, pricing, affordability meters, reason-code bars, decision trace and economics |
| **Strategy Lab** | Move policy levers, compare against baseline, click the profit/approval frontier to set a cutoff, view the grade pricing grid, and size a challenger experiment |
| **Collections & Retention** | Segment cards, delinquency mix, priority bands, filterable/paginated queue, account detail with recommended treatment and expected net value |
| **Governance** | Tabbed model card, fairness & ethics methodology, data-quality checks, reason-code library, policy defaults and grade grid |
| **API Playground** | Pick any endpoint, edit the JSON, send a real request and inspect status, latency and the raw response |
| **Case Study** | Long-form narrative covering problem, data, approach, results, explainability, policy, collections, fairness and limitations |

Design: warm off-white canvas `#F4F5F1`, deep forest sidebar `#0D1F1A`, emerald accent `#0E7A5F`, lime highlight `#B7F36B`, `DM Sans` + `Instrument Serif`, dark data-rich charts.

---

## Architecture

```text
                     ┌──────────────────────────────────────────────┐
                     │  React + Vite + TypeScript + Tailwind SPA    │
                     │  Decision Studio · Strategy Lab              │
                     │  Collections · Governance                    │
                     │  API Playground · Case Study                 │
                     └───────────────────────┬──────────────────────┘
                                             │ typed fetch client (/api/*)
                     ┌───────────────────────▼──────────────────────┐
                     │  FastAPI (backend/app/main.py)               │
                     │                                              │
                     │  core/scoring.py     LightGBM + Platt + SHAP │
                     │  core/policy.py      overlays, grades, price │
                     │  core/decisions.py   decision + trace + econ │
                     │  core/strategy.py    holdout sim + frontier  │
                     │  core/experiments.py sample-size planner     │
                     │  core/collections.py queue, segments, value  │
                     │  core/overview.py    dashboard payload       │
                     │  core/runtime.py     artifacts + demo state  │
                     └───────────────────────┬──────────────────────┘
                                             │ loads once at startup
                     ┌───────────────────────▼──────────────────────┐
                     │  backend/app/artifacts/                      │
                     │  underwriting_model.txt/.json                │
                     │  behavioural_model.txt/.json                 │
                     │  portfolio.json · collections.json           │
                     │  monitoring.json · governance.json · meta    │
                     └───────────────────────▲──────────────────────┘
                                             │ generated offline
                     ┌───────────────────────┴──────────────────────┐
                     │  ml/beacon_ml/ (modular training pipeline)   │
                     │  config · data · metrics · policy_math       │
                     │  underwriting · behavioural · reporting      │
                     │  CLI: ml/train_models.py                     │
                     └──────────────────────────────────────────────┘
```

In the single-service deployment, the same FastAPI process also serves the built SPA and handles client-side route fallbacks.

---

## Results (holdout, reproducible with `python ml/train_models.py`)

### Underwriting champion — LightGBM + Platt calibration

Data: Kaggle Credit Risk Dataset (32,581 rows, 21.82% default). Stratified split: 21,720 train / 4,344 calibration / 6,517 holdout.

| Metric | Value |
| --- | ---: |
| AUC | **0.9011** |
| Gini | **0.8021** |
| KS | **0.6475** |
| Brier score | **0.0810** |
| Log loss | **0.2752** |
| Mean predicted PD | 21.81% |
| Observed default rate | 21.82% |
| Score PSI (train vs holdout) | 0.002 |

Challengers on the same holdout:

| Model | Role | AUC | Gini | Brier |
| --- | --- | ---: | ---: | ---: |
| LightGBM + Platt | Champion | 0.9011 | 0.8021 | 0.0810 |
| WOE logistic scorecard | Challenger | 0.8142 | 0.6283 | 0.1179 |
| Raw logistic regression | Baseline | ≈ 0.79 | — | — |

Score scaling: `factor = 20 / ln(2) = 28.8539`, `offset = 660 − factor × ln(10) = 593.5614`, `score = offset − factor × calibrated_logit`. Platt parameters: `a ≈ 1.289122`, `b ≈ 0.402716`.

### Behavioural model — LightGBM + Platt calibration

Data: UCI Default of Credit Card Clients (30,000 rows, 22.12% next-month default). Holdout: 6,000 accounts.

| Metric | Value |
| --- | ---: |
| AUC | **0.7813** |
| Gini | **0.5627** |
| KS | **0.4273** |
| Brier score | **0.1343** |
| Log loss | **0.4277** |
| Mean predicted PD | 22.58% |
| Observed default rate | 22.12% |

### Baseline policy (`POL-2026.1`) on the 6,517-account holdout

Approve cutoff 640 · review floor 600 · max LTI 40% · max PTI 20% · prior default blocks auto-approval · hard caps LTI 60% / PTI 35% · minimum 2 years credit history and 1 year employment.

| Outcome | Value |
| --- | ---: |
| Approval rate | **52.59%** (3,427 accounts) |
| Review rate | 31.64% (2,062 accounts) |
| Decline rate | 15.77% (1,028 accounts) |
| Approved volume | $32,021,525 |
| Average approved loan | $9,343.89 |
| Average APR | 14.64% |
| Weighted PD | 5.22% |
| Actual approved default rate | **5.95%** |
| Expected loss | $1,086,228.92 (3.39% of volume) |
| Expected profit | **$456,019.94** (1.42% margin) |

Grade approvals under baseline: A 85.59% (2,145 accounts), B 73.75%, C 56.59%, D/E 0%.

Policy presets simulated on the same holdout:

| Preset | Cutoffs / overlays | Approval | Weighted PD | Actual default | Expected profit | Volume |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| **Growth** | 620 / 580 / 50% / 25% / prior allowed | 66.46% | 7.51% | 7.43% | $382,042.69 | $41.06M |
| **Balanced** | Baseline | 52.59% | 5.22% | 5.95% | $456,019.94 | $32.02M |
| **Conservative** | 660 / 620 / 35% / 18% / prior blocked | 42.00% | 3.33% | 4.24% | $394,521.38 | $25.47M |

Frontier takeaways: loosening to a 560 cutoff produces roughly −$533K expected profit, while 730 produces about +$107K on 7.47% approval. Growth adds volume but dilutes profit — the central trade-off the Strategy Lab makes visible.

Economics basis (36 months, undiscounted, illustrative):

```text
expected profit = APR × 0.54 × EAD − 3.5% × 0.54 × EAD − 1.2% × EAD − PD × 65% × EAD
```

`avg_outstanding_factor = 0.54`, `funding_cost = 3.5%`, `servicing = 1.2% of EAD`, `LGD = 65%`.

Grade grid: A `score ≥ 685` → 10.9% · B `660–684` → 15.9% · C `635–659` → 22.9% · D `605–634` → 29.9% · E `< 605` → 34.9%.

### Collections & retention — behavioural holdout sample (n = 1,300)

| Metric | Value |
| --- | ---: |
| Accounts in queue | 1,300 |
| Total balance (USD, illustrative FX) | $2,290,655 |
| Average balance | $1,762.04 |
| Weighted PD / observed default | 21.06% / 22.69% |
| High priority (P1–P2) | 247 accounts · 32.45% of balance ($743,403) |
| Expected recovery · no contact | $1,904,671 |
| Expected recovery · with treatment | $2,023,188 |
| Treatment cost | $8,041.50 |
| Incremental recovery | $118,516.57 |
| Net value | **$110,474.72** |
| ROI on contact cost | **13.74×** |

Segments: `early_intervention` (current, PD ≥ 15%), `collections` (1–2 months past due), `recovery` (3+ months past due), `retention` (current, lower PD). Priority = `100 × (0.40 × balance percentile + 0.35 × PD percentile + 0.25 × delinquency severity)`; bands P1 ≥ 75, P2 ≥ 55, P3 ≥ 35, P4 otherwise.

Assumptions (all shown in the UI): UCI balances are converted from NT$ at a fixed illustrative `32.5 TWD/USD`; card LGD is 80%; base recovery = `clamp(1 − PD × LGD, 0.05, 1)`; treatment uplifts (digital nudge +6 pp at $1.50, outbound call +10 pp at $14, recovery specialist +14 pp at $45, relationship outreach +3 pp at $6) are illustrative planning assumptions, **not causal estimates**.

### Fairness screens

| Model | Attribute (excluded from model) | Result |
| --- | --- | --- |
| Underwriting | Age band | Passes four-fifths; approval-rate AIR range ≈ 0.94–1.00 (20–24 band lowest) |
| Behavioural | Sex | Passes four-fifths; top-20% high-risk flag rate Female 19.1% vs Male 21.3%, AIR ≈ 0.897 |

These are early-warning screens on finite holdout samples — not fair-lending legal determinations. Bands above 39 have smaller sample counts.

---

## Data transparency

| Dataset | Source | Licence | Used for |
| --- | --- | --- | --- |
| Credit Risk Dataset | [Kaggle — laotse/credit-risk-dataset](https://www.kaggle.com/datasets/laotse/credit-risk-dataset) | CC0: Public Domain | Underwriting model, Strategy Lab, fair-lending screen |
| Default of Credit Card Clients | [UCI ML Repository, ID 350](https://archive.ics.uci.edu/dataset/350/default+of+credit+card+clients) | CC BY 4.0 | Behavioural model, collections queue, fairness screen |

- The Kaggle dataset is **simulated / synthetic** credit applications (32,581 rows, 21.82% default).
- `loan_grade` and `loan_int_rate` are excluded: both are post-assessment / lender-assigned fields and would leak the target.
- Underwriting uses 8 features: income, home ownership, employment tenure, loan purpose, loan amount, loan-to-income, prior default flag, credit history length. Age band is retained in the holdout for monitoring only and is **never** passed to the model.
- Behavioural uses 10 features derived from credit limit, utilisation, repayment status and payment behaviour. `SEX`, `EDUCATION`, `MARRIAGE` and `AGE` are excluded from model inputs; sex is retained in the holdout for outcome monitoring only.
- Raw datasets are not committed (they are large). Download them into `data/raw/` using the filenames below before retraining:

```text
data/raw/credit_risk_dataset.csv
data/raw/uci/default of credit card clients.xls
```

Trained artifacts **are** committed under `backend/app/artifacts/`, so the API and dashboard run immediately without downloading data or retraining.

The repository includes a modular training pipeline under `ml/beacon_ml/`:

| Module | Responsibility |
| --- | --- |
| `config.py` | Paths, random seed, scorecard scaling, grade grid, default policy mirror, feature specs, dataset metadata |
| `data.py` | Dataset loading, encodings and feature engineering |
| `metrics.py` | AUC/Gini/KS, ROC, calibration deciles, PSI helpers |
| `policy_math.py` | Score scaling, policy mirror, amortisation and loan economics |
| `underwriting.py` | Champion training, Platt calibration, WOE and raw logistic challengers, holdout evaluation, exports |
| `behavioural.py` | Behavioural champion, fairness screen, collections sample export |
| `reporting.py` | Monitoring, governance, model-card and metadata documents |
| `ml/train_models.py` | Thin argparse CLI that orchestrates the pipeline |

Retrain and regenerate all artifacts:

```bash
python ml/train_models.py
# or: python ml/train_models.py --raw-dir data/raw --artifacts-dir backend/app/artifacts
```

---

## Quickstart (local)

**Prerequisites:** Python 3.12+, Node.js 20+ (22 recommended), npm.

### 1. Backend — FastAPI on port 8000

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate

pip install -r backend/requirements-dev.txt
uvicorn backend.app.main:app --reload --port 8000
```

- Swagger UI: http://127.0.0.1:8000/docs
- Health: http://127.0.0.1:8000/api/health
- Artifacts load once at startup; the first start takes a few seconds.

### 2. Frontend — Vite dev server on port 5173

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to `http://127.0.0.1:8000`.

### 3. Production-style single-service run

```bash
cd frontend && npm run build && cd ..
# Windows PowerShell: $env:SERVE_STATIC="true"; $env:STATIC_DIR="frontend/dist"
SERVE_STATIC=true STATIC_DIR=frontend/dist uvicorn backend.app.main:app --port 8000
```

Open http://127.0.0.1:8000 — FastAPI serves both the API and the built SPA, with SPA fallback for client-side routes.

### 4. Tests

```bash
pip install -r backend/requirements-dev.txt
pytest backend/tests -q        # 39 tests
cd frontend && npm run typecheck && npm run build
```

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `ARTIFACTS_DIR` | `backend/app/artifacts` | Model and JSON artifacts directory |
| `STATIC_DIR` | `frontend/dist` | Built SPA directory when static serving is on |
| `SERVE_STATIC` | `false` | `true` mounts the SPA at `/` with client-route fallback |
| `ALLOWED_ORIGINS` | localhost dev origins | Comma-separated CORS origins |
| `VITE_API_URL` (frontend build-time) | empty = same origin | API base URL for the Vercel/split deployment |

---

## API reference

Base URL locally: `http://127.0.0.1:8000`. Interactive docs at `/docs`; OpenAPI JSON at `/openapi.json`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness, model versions, dataset sizes |
| `GET` | `/api/meta` | Product parameters, grade grid, policy presets, datasets |
| `GET` | `/api/overview` | Headline KPIs, decision mix, frontier, grade mix, fairness, checks, feed |
| `POST` | `/api/decision` | Score an application, apply policy, return reason codes, trace, economics |
| `POST` | `/api/behavioural/score` | Score one credit-card account with the behavioural model |
| `POST` | `/api/strategy/simulate` | Replay the holdout under policy levers; returns metrics, tables and frontier |
| `POST` | `/api/experiments/sample-size` | Two-proportion sample-size plan, MDE curve and guidance |
| `GET` | `/api/collections` | Collections queue; query `segment`, `priority_band`, `limit` (1–500), `offset` |
| `GET` | `/api/monitoring` | Holdout diagnostics, PSI, fairness, challengers, checks, decision feed |
| `GET` | `/api/governance` | Model card, fairness methodology, data quality, reason codes, policy |
| `GET` | `/api/model-card` | Compact model card plus calibration, importance, scaling and Platt parameters |

Example — real-time decision:

```bash
curl -X POST http://127.0.0.1:8000/api/decision \
  -H "Content-Type: application/json" \
  -d '{
    "purpose": "PERSONAL",
    "loan_amount": 12000,
    "term_months": 36,
    "annual_income": 72000,
    "employment_length": 4.0,
    "home_ownership": "MORTGAGE",
    "credit_history_years": 6,
    "prior_default": false,
    "age_band": "30-34"
  }'
```

That application returns score **705**, grade **A**, PD **2.06%**, decision **APPROVE**, APR **10.9%**, monthly payment **$392.30**, expected profit **$174.96**, plus three positive reasons and a full eight-rule decision trace.

Example — strategy simulation:

```bash
curl -X POST http://127.0.0.1:8000/api/strategy/simulate \
  -H "Content-Type: application/json" \
  -d '{"approve_cutoff":620,"review_floor":580,"max_lti":0.5,"max_pti":0.25,"auto_decline_prior_default":false}'
```

Statefulness is deliberately minimal and demo-only: the strategy cache and recent-decision feed are in-memory, reset on restart, and no customer data is stored. There is no authentication in the demo beyond CORS; add auth, rate limiting and an audit store before any real use.

---

## Deployment

### Option A — single free Render service (recommended)

The root `Dockerfile` is multi-stage: Node builds the SPA, then Python installs the API, copies the built SPA to `/app/static` and serves everything from FastAPI on `$PORT`. It exposes a Docker `HEALTHCHECK` on `/api/health`.

**Blueprint deploy:**

1. Push the repository to GitHub.
2. In Render: **New → Blueprint**, select the repo. Render reads `render.yaml` and creates the free Docker web service `beacon-credit-risk`.
3. After the first deploy, copy the service URL (e.g. `https://beacon-credit-risk.onrender.com`).

`render.yaml` sets `SERVE_STATIC=true`, `STATIC_DIR=/app/static`, `ALLOWED_ORIGINS=*` (restrict this for a real deployment) and `healthCheckPath=/api/health`. Free services spin down after idle time, so the first request may take a moment.

**Manual deploy without the blueprint:** create a Render Web Service from the repo, runtime **Docker**, root `Dockerfile`, health check `/api/health`, and add the same env vars. To deploy without Git integration, use a Deploy Hook URL.

### Option B — split frontend on Vercel + API on Render

1. Deploy the API as a Render Web Service (Python or Docker) with root `backend` and start command:
   `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   Set `ALLOWED_ORIGINS` to your Vercel URL (e.g. `https://your-app.vercel.app`).
2. Import the repo into Vercel with **Root Directory = `frontend`**. `frontend/vercel.json` handles SPA rewrites.
3. Set Vercel environment variable `VITE_API_URL=https://<your-render-service>.onrender.com` and redeploy.

If you prefer Vercel's own GitHub integration, that handles the frontend automatically. The included Actions workflow can also deploy it via CLI when the secrets below are configured.

---

## CI/CD with GitHub Actions

Two workflows live in `.github/workflows/`:

### `ci.yml` — continuous integration

Triggers on every pull request to `main`, on `workflow_dispatch`, and as a reusable workflow called by the deploy pipeline.

| Job | What it does |
| --- | --- |
| **Backend tests (FastAPI)** | Python 3.12, installs `backend/requirements-dev.txt`, runs the 39-test pytest suite against the real FastAPI app and checked-in artifacts, byte-compiles `backend/app` and `ml` |
| **Frontend typecheck & build** | Node 22, `npm ci`, `tsc --noEmit`, Vite production build, uploads `frontend-dist` artifact |
| **Docker build & smoke test** | Builds the root Dockerfile, runs the container, waits for `/api/health`, checks `/api/health` reports `"status":"ok"`, and verifies `/` and `/strategy` serve the SPA shell |

### `deploy.yml` — continuous deployment

Triggers on pushes to `main` and on `workflow_dispatch`. The `production-deploy` concurrency group prevents overlapping releases.

```text
push to main
   └─► ci (reuses ci.yml: tests + typecheck/build + Docker smoke test)
         ├─► publish-image   → ghcr.io/<owner>/<repo>:latest, :main, :sha-<commit>
         ├─► deploy-render   → POST Render deploy hook, optional health smoke check
         └─► deploy-vercel   → Vercel CLI pull / build / deploy --prod
```

Every deployment target is optional. If its secrets are absent, the job logs a notice and skips cleanly, so CI and container publishing still work on a fresh repository.

**Configure secrets** in GitHub → Settings → Secrets and variables → Actions:

| Secret | Used by | Where to get it |
| --- | --- | --- |
| `RENDER_DEPLOY_HOOK_URL` | Render deploy | Render service → Settings → Deploy Hook → copy URL |
| `VERCEL_TOKEN` | Vercel deploy | Vercel account settings → Tokens |
| `VERCEL_ORG_ID` | Vercel deploy | `frontend/.vercel/project.json` after `vercel link`, or team settings |
| `VERCEL_PROJECT_ID` | Vercel deploy | Same as above |

**Configure repository variables** (Settings → Secrets and variables → Actions → Variables):

| Variable | Used by | Value |
| --- | --- | --- |
| `VITE_API_URL` | Vercel build | Your Render API URL, e.g. `https://beacon-credit-risk.onrender.com` |
| `RENDER_APP_URL` | Render smoke check | Same Render URL; when set, the workflow polls `/api/health` for up to 10 minutes after triggering the deploy hook |

Notes:

- Container images are published to GitHub Container Registry using the built-in `GITHUB_TOKEN`; no extra secret is needed. The first package may need **Packages → package settings → visibility** adjusted if you want it public.
- `render.yaml` sets `autoDeploy: false` so production releases flow through this workflow. If you enable Render's Git auto-deploy instead, remove or disable the `RENDER_DEPLOY_HOOK_URL` secret to avoid double deploys.
- Vercel CLI commands run from `frontend/`; the Vercel project's Root Directory should be `frontend`.
- GitHub Actions badge (replace `OWNER/REPO` after pushing): `https://github.com/OWNER/REPO/actions/workflows/ci.yml/badge.svg`.

---

## Repository layout

```text
.
├── .github/workflows/
│   ├── ci.yml                  # tests, typecheck/build, Docker smoke test
│   └── deploy.yml              # CI gate → GHCR image + Render + Vercel
├── backend/
│   ├── requirements.txt        # FastAPI, uvicorn, pydantic, numpy, lightgbm
│   ├── requirements-dev.txt    # + pytest, httpx
│   ├── app/
│   │   ├── main.py             # FastAPI app, endpoints, SPA fallback
│   │   ├── config.py           # env-driven settings
│   │   ├── schemas.py          # Pydantic v2 request contracts
│   │   ├── core/               # scoring, policy, decisions, strategy, collections, experiments, overview, runtime
│   │   └── artifacts/          # trained models + JSON evidence packs
│   └── tests/                  # pytest + TestClient suite (39 tests)
├── frontend/
│   ├── src/
│   │   ├── App.tsx             # routes
│   │   ├── components/         # Layout (sidebar/topbar), shared UI primitives
│   │   ├── lib/                # typed API client, formatters, useApi hook
│   │   └── pages/              # DecisionStudio, StrategyLab, Collections, Governance, ApiPlayground, CaseStudy
│   ├── vercel.json             # SPA rewrites for Vercel
│   └── package.json            # React 18, Vite 6, Tailwind 3, Recharts 2, lucide-react
├── ml/
│   ├── beacon_ml/              # modular training package
│   └── train_models.py         # thin CLI
├── data/raw/                   # place downloaded datasets here (gitignored)
├── Dockerfile                  # multi-stage single-service image
├── render.yaml                 # Render Blueprint
├── .dockerignore / .gitignore
└── README.md
```

---

## Interview talking points

- **Why LightGBM plus a challenger?** The champion reaches AUC 0.901 versus ≈ 0.79 for raw logistic regression and 0.814 for a WOE scorecard. The WOE scorecard stays in the pack as the transparent benchmark a validator will ask for, and Platt calibration makes probabilities usable in expected-loss arithmetic rather than just ranking.
- **Calibration matters.** Mean predicted PD is 21.81% against 21.82% observed; calibration is shown by decile rather than only ROC. The scorecard is scaled at 20 points per doubling of odds.
- **Reason codes are additive.** Exact TreeSHAP contributions × Platt slope × score factor give score-point impacts. Positive SHAP = adverse reason; negative SHAP = favourable factor. Local and global explanations share one source.
- **The model is not the decision.** Policy overlays (cutoffs, affordability, prior default, tenure) sit above the model, with hard caps, a stressed APR and a full rule trace. Referred offers are resized to fit caps; declines get no offer.
- **Appetite is a frontier, not a number.** Baseline approves 52.6% at 5.95% actual default and $456K expected profit. Growth adds ~14 points of approval and ~$9M volume but lowers profit by ~$74K. Strategy Lab lets a committee see and debate that trade-off; the Experiment Planner sizes the test before anything goes live.
- **Collections value is explicit and honest.** Baseline recovery, treatment uplift, cost and net value are shown per account and per segment, with a clear statement that uplifts are illustrative, not causal. Priority blends balance at risk, PD and delinquency.
- **Fairness is monitored, never modelled.** Protected attributes are excluded, leakage fields are removed, and four-fifths screens are run on holdout outcomes with sample-size caveats. The governance pack separates evidence from legal conclusions.
- **Operational realism.** The Docker image is smoke-tested in CI, deploys are gated by tests, the Render blueprint has a health check, and the API/SPA are served from one origin. Demo limitations (in-memory state, no auth, public data) are stated up front.

---

## Limitations

- Benchmark data only: the underwriting source is simulated and the behavioural source is a 2005 Taiwanese card portfolio. Metrics are not evidence about any live portfolio.
- Simplified economics: single 36-month basis, no discounting, fees, prepayment or timing; LGD, funding cost and servicing cost are fixed assumptions.
- Recovery uplifts and treatment costs are illustrative planning assumptions, not causal estimates from a randomised trial.
- Fairness screens use coarse single attributes on finite samples; age bands above 39 have small counts. They do not test disparate treatment or proxy discrimination.
- Demo runtime has in-memory strategy cache and decision feed, no database, no authentication and no PII storage. Production would add auth, audit logging, rate limits, an event store, drift/calibration monitoring by vintage, reject inference, out-of-time validation and model-risk sign-off.
