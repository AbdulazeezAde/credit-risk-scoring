/* Typed API client for the Beacon Credit Risk FastAPI service. */

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '')

export const apiBase = API_BASE

export class ApiError extends Error {
  status: number
  detail: string
  constructor(status: number, detail: string) {
    super(detail)
    this.status = status
    this.detail = detail
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let detail = `${res.status} ${res.statusText}`
  try {
    const body = await res.json()
    if (typeof body?.detail === 'string') {
      detail = body.detail
    } else if (Array.isArray(body?.detail)) {
      detail = body.detail
        .map((item: any) => `${(item.loc ?? []).slice(1).join('.') || 'request'}: ${item.msg}`)
        .join('; ')
    } else if (body?.detail) {
      detail = JSON.stringify(body.detail)
    }
  } catch {
    /* keep default */
  }
  return new ApiError(res.status, detail)
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(options.headers as Record<string, string> | undefined) }
  if (options.body !== undefined && options.body !== null) {
    headers['Content-Type'] = 'application/json'
  }
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, { ...options, headers })
  } catch {
    throw new ApiError(0, 'Could not reach the Beacon API. Check that the FastAPI server is running and VITE_API_URL is correct.')
  }
  if (!res.ok) throw await parseError(res)
  return (await res.json()) as T
}

/* ------------------------------------------------------------------ */
/* Shared types                                                        */
/* ------------------------------------------------------------------ */
export type DecisionType = 'APPROVE' | 'REFER' | 'DECLINE'

export interface HealthResponse {
  status: string
  app: string
  api_version: string
  underwriting_model: { name: string; version: string }
  behavioural_model: { name: string; version: string }
  policy_version: string
  portfolio_n: number
  collections_n: number
  artifacts_generated_at: string
}

export interface Preset {
  id: string
  name: string
  tagline: string
  policy: PolicyLevers
  resolved: Record<string, any>
}

export interface MetaResponse {
  app_name: string
  generated_at: string
  underwriting_model: { name: string; version: string }
  behavioural_model: { name: string; version: string }
  policy_version: string
  score_min: number
  score_max: number
  portfolio_n: number
  datasets: Array<{ name: string; url: string; license: string; use: string }>
  api_version: string
  grade_bands: Array<{ grade: string; min_score: number; max_score: number; apr: number; label: string; description: string }>
  policy: {
    version: string
    defaults: Record<string, any>
    levers: string[]
    presets: Preset[]
  }
  product: {
    min_loan: number
    max_loan: number
    terms: number[]
    purposes: Array<{ id: string; label: string }>
    home_ownership: Array<{ id: string; label: string }>
    age_bands: string[]
  }
  decision_labels: Record<string, string>
  collections_segments: Array<{ id: string; label: string; description: string }>
}

export interface GradeBand {
  grade: string
  min_score: number
  max_score: number
  apr: number
  label: string
  description: string
}

export interface OverviewResponse {
  headline: {
    portfolio_accounts: number
    approval_rate: number
    review_rate: number
    decline_rate: number
    approved_accounts: number
    approved_volume: number
    average_loan_size: number
    weighted_pd: number
    actual_default_rate: number
    expected_loss: number
    expected_loss_rate: number
    expected_profit: number
    expected_profit_rate: number
    expected_profit_per_approved: number
    avg_apr: number
    collection_accounts: number
    collection_balance: number
    collection_high_priority_accounts: number
  }
  decision_mix: Array<{ id: DecisionType; label: string; accounts: number; share: number }>
  frontier: FrontierPoint[]
  grade_mix: Array<{
    grade: string
    label: string
    apr: number
    accounts: number
    share: number
    approval_rate: number
    avg_pd: number
    actual_default_rate: number
    approved_accounts: number
  }>
  fairness: {
    attribute_label: string
    min_air: number
    min_air_group: string
    four_fifths_pass: boolean
    groups: Array<{ group: string; applications: number; approval_rate: number; air: number }>
  }
  monitoring: {
    checks: Array<MonitoringCheck>
    review_count: number
    status: string
  }
  models: {
    underwriting: ModelSummary
    behavioural: ModelSummary & { fairness_min_air: number }
  }
  policy: {
    version: string
    levers: Record<string, any>
    hard_caps: Record<string, number>
    grade_bands: GradeBand[]
  }
  taxonomy: { purposes: Record<string, string>; age_bands: string[] }
  recent_decisions: DecisionFeedItem[]
  portfolio: { n: number; source: string; split: Record<string, number> | null; note: string }
  data_note: string
}

export interface ModelSummary {
  name: string
  version: string
  status: string
  auc: number
  gini: number
  ks: number
  brier: number
  log_loss: number
  mean_predicted_pd: number
  observed_default_rate: number
  best_iteration: number
  features: number
  training_rows: number
}

export interface MonitoringCheck {
  id: string
  label: string
  metric: string
  value: number
  display: string
  threshold: string
  status: 'healthy' | 'review'
  detail: string
}

export interface DecisionFeedItem {
  id: string
  source: 'live' | 'holdout'
  requested_amount: number
  purpose: string
  purpose_label: string
  score: number
  grade: string
  pd: number
  pd_percent: number
  decision: DecisionType
  decision_label: string
  created_at?: string
}

/* ------------------------------------------------------------------ */
/* Decisioning                                                         */
/* ------------------------------------------------------------------ */
export interface DecisionRequest {
  purpose: string
  loan_amount: number
  term_months: number
  annual_income: number
  employment_length: number | null
  home_ownership: string
  credit_history_years: number
  prior_default: boolean
  age_band?: string | null
}

export interface ReasonCode {
  code: string
  feature: string
  feature_label: string
  title: string
  detail: string
  direction: 'adverse' | 'favorable'
  impact_points: number
  impact_logodds: number
  shap_logodds: number
}

export interface DecisionTraceRule {
  id: string
  rule: string
  status: 'pass' | 'refer' | 'fail'
  detail: string
}

export interface DecisionResponse {
  decision_id: string
  created_at: string
  source: string
  model: { name: string; version: string; model_type: string; target: string; horizon: string }
  policy: Record<string, any> & { version: string }
  decision: DecisionType
  decision_label: string
  decision_summary: string
  score: number
  score_range: { min: number; max: number }
  grade: string
  risk_profile: string
  risk_profile_description: string
  pd: number
  pd_percent: number
  pricing: {
    grade: string
    grade_label: string
    apr: number
    apr_percent: number
    term_months: number
    monthly_payment: number
    monthly_payment_on_recommended: number
  }
  offer: {
    requested_amount: number
    approved_amount: number
    recommended_amount: number
    is_indicative: boolean
    max_affordable_amount: number
    product_min: number
    product_max: number
  }
  affordability: {
    annual_income: number
    monthly_income: number
    loan_to_income: number
    monthly_payment: number
    payment_to_income: number
    stressed_apr: number
    stressed_monthly_payment: number
    stressed_payment_to_income: number
    residual_income: number
    max_affordable_amount: number
    caps: {
      lti_overlay: number
      pti_overlay: number
      lti_hard: number
      pti_hard: number
      affordability_pti: number
    }
  }
  reason_codes: { adverse: ReasonCode[]; positive: ReasonCode[] }
  explainability: { method: string; top_adverse: number; top_positive: number; note: string }
  decision_trace: DecisionTraceRule[]
  economics: {
    basis_amount: number
    lgd: number
    funding_cost_rate: number
    servicing_cost_rate: number
    avg_outstanding_factor: number
    interest_income: number
    funding_cost: number
    servicing_cost: number
    expected_loss: number
    expected_profit: number
    expected_profit_rate: number
    expected_loss_rate: number
    note: string
  }
  applicant: {
    purpose: string
    purpose_label: string
    loan_amount: number
    term_months: number
    annual_income: number
    employment_length: number | null
    home_ownership: string
    home_ownership_label: string
    credit_history_years: number
    prior_default: boolean
    age_band: string | null
    loan_to_income: number
  }
  monitoring: { age_band: string | null; age_band_used_in_model: boolean; age_bands: string[]; note: string }
}

/* ------------------------------------------------------------------ */
/* Strategy Lab                                                        */
/* ------------------------------------------------------------------ */
export interface PolicyLevers {
  approve_cutoff: number
  review_floor: number
  max_lti: number
  max_pti: number
  auto_decline_prior_default: boolean
}

export interface SimulationMetrics {
  total_accounts: number
  approved_accounts: number
  review_accounts: number
  declined_accounts: number
  approval_rate: number
  review_rate: number
  decline_rate: number
  approved_volume: number
  average_loan_size: number
  weighted_pd: number
  average_pd: number
  avg_apr: number
  actual_default_rate: number
  expected_loss: number
  expected_loss_rate: number
  expected_profit: number
  expected_profit_rate: number
  expected_profit_per_approved: number
  interest_income: number
  funding_cost: number
  servicing_cost: number
}

export interface FrontierPoint {
  cutoff: number
  approval_rate: number
  review_rate: number
  decline_rate: number
  approved_volume: number
  weighted_pd: number
  actual_default_rate: number
  expected_loss: number
  expected_profit: number
  expected_profit_rate: number
}

export interface SimulationResponse {
  policy: PolicyLevers & Record<string, any>
  economics: Record<string, number>
  metrics: SimulationMetrics
  baseline_metrics: SimulationMetrics
  by_grade: Array<{
    grade: string
    label: string
    apr: number
    accounts: number
    share: number
    approval_rate: number
    approved_accounts: number
    approved_volume: number
    average_pd: number
    actual_default_rate: number
    expected_profit: number
    expected_profit_rate: number
  }>
  by_purpose: Array<{
    purpose: string
    label: string
    accounts: number
    portfolio_default_rate: number
    approval_rate: number
    approved_accounts: number
    approved_volume: number
    average_pd: number
    actual_default_rate: number
    expected_profit: number
  }>
  frontier: FrontierPoint[]
  policy_version: string
  portfolio: { n: number; source: string | null; split: Record<string, number> | null }
}

export interface ExperimentRequest {
  baseline_rate: number
  mde_relative: number
  alpha: number
  power: number
  daily_traffic: number
  variants: number
}

export interface ExperimentResponse {
  inputs: Record<string, number>
  design: {
    treatment_rate: number
    absolute_lift: number
    relative_lift: number
    comparisons: number
    bonferroni_adjusted: boolean
    adjusted_alpha: number
    z_alpha: number
    z_beta: number
    test: string
  }
  sample_per_arm: number
  control_sample: number
  challenger_samples_total: number
  total_sample: number
  daily_traffic_per_arm: number
  duration_days: number
  duration_weeks: number
  mde_curve: Array<{
    relative_mde: number
    relative_mde_pct: number
    absolute_lift: number
    treatment_rate: number
    sample_per_arm: number
    total_sample: number
    duration_days: number
  }>
  guidance: string[]
  interpretation: string
}

/* ------------------------------------------------------------------ */
/* Collections                                                         */
/* ------------------------------------------------------------------ */
export interface CollectionsResponse {
  meta: {
    n: number
    source: string | null
    generated_at: string | null
    model: { name: string; version: string; target: string; horizon: string; auc: number; gini: number; brier: number; observed_default_rate: number }
    assumptions: Record<string, any>
    fairness: { attribute_label: string; four_fifths_pass: boolean; min_air: number; min_air_group: string }
    note: string
  }
  summary: {
    accounts: number
    total_balance: number
    average_balance: number
    average_pd: number
    weighted_pd: number
    observed_default_rate: number
    expected_recovery_baseline: number
    expected_recovery_treatment: number
    treatment_cost: number
    incremental_recovery: number
    net_value: number
    roi_on_cost: number
    high_priority_accounts: number
    high_priority_balance: number
    high_priority_share: number
  }
  segments: Array<{
    id: string
    label: string
    description: string
    accounts: number
    share: number
    balance: number
    balance_share: number
    avg_pd: number
    weighted_pd: number
    avg_score: number
    observed_default_rate: number
    expected_recovery_baseline: number
    expected_recovery_treatment: number
    treatment_cost: number
    incremental_recovery: number
    net_value: number
    default_treatment: string
  }>
  treatments: Array<{
    id: string
    name: string
    channel: string
    description: string
    cost_per_account: number
    uplift_pp: number
    accounts: number
    balance: number
    treatment_cost: number
    incremental_recovery: number
    net_value: number
    cost_per_dollar_recovered: number | null
  }>
  priority_bands: Array<{ id: string; label: string; accounts: number; share: number; balance: number; net_value: number }>
  delinquency_mix: Array<{ label: string; accounts: number; share: number; balance: number; observed_default_rate: number }>
  queue: QueueRow[]
  queue_meta: {
    filtered_total: number
    total: number
    limit: number
    offset: number
    segment: string | null
    priority_band: string | null
    returned: number
  }
}

export interface QueueRow {
  rank: number
  id: string
  balance: number
  credit_limit: number
  utilization: number
  pay_0: number
  months_delinquent: number
  delinquency_bucket: string
  score: number
  pd: number
  pd_percent: number
  segment: string
  segment_label: string
  treatment: string
  treatment_name: string
  channel: string
  priority_score: number
  priority_band: string
  priority_label: string
  expected_recovery_baseline: number
  expected_recovery_treatment: number
  cost: number
  incremental_value: number
  net_value: number
  actual_default: number
}

export interface CollectionsQuery {
  segment?: string | null
  priority_band?: string | null
  limit?: number
  offset?: number
}

/* ------------------------------------------------------------------ */
/* Monitoring / governance                                             */
/* ------------------------------------------------------------------ */
export interface RocPoint {
  fpr: number
  tpr: number
  threshold: number
}

export interface CalibrationPoint {
  decile: number
  n: number
  predicted: number
  observed: number
  min_pd: number
  max_pd: number
}

export interface ScoreDistribution {
  bins: Array<{ range: string; midpoint: number; good: number; bad: number }>
  mean_good: number
  mean_bad: number
  mean_score: number
}

export interface FeatureImportance {
  feature: string
  label: string
  importance: number
  mean_abs_logodds: number
}

export interface FairnessGroup {
  group: string
  applications?: number
  approvals?: number
  approval_rate?: number
  accounts?: number
  flagged?: number
  flag_rate?: number
  avg_pd: number
  observed_default_rate: number
  approved_default_rate?: number
  approved_avg_pd?: number
  flagged_default_rate?: number
  air: number
}

export interface FairnessDoc {
  attribute: string
  attribute_label: string
  excluded_from_model: boolean
  groups: FairnessGroup[]
  min_air: number
  min_air_group: string
  max_air: number
  four_fifths_pass: boolean
  note: string
  flag_threshold_pd?: number
}

export type ChallengerRow = {
  name: string
  model_type: string
  role: string
  status: string
  metrics: Record<string, any>
}

export interface MonitoringResponse {
  generated_at: string
  holdout_n: number
  underwriting: {
    name: string
    version: string
    model_type: string
    metrics: Record<string, any>
    roc: RocPoint[]
    calibration: CalibrationPoint[]
    score_distribution: ScoreDistribution
    feature_importance: FeatureImportance[]
    grade_summary: Array<Record<string, any>>
    psi: { score: number; features: Array<{ feature: string; label: string; psi: number }>; note: string }
    fairness: FairnessDoc
  }
  behavioural: {
    name: string
    version: string
    model_type: string
    metrics: Record<string, any>
    roc: RocPoint[]
    calibration: CalibrationPoint[]
    feature_importance: FeatureImportance[]
    fairness: FairnessDoc
    training_data: Record<string, any>
  }
  challengers: ChallengerRow[]
  checks: MonitoringCheck[]
  decision_feed: DecisionFeedItem[]
  score_range: { min: number; max: number }
}

export interface GovernanceResponse {
  generated_at: string
  model_card: {
    name: string
    version: string
    status: string
    owner: string
    model_type: string
    target: string
    horizon: string
    intended_use: string[]
    out_of_scope: string[]
    features: string[]
    feature_labels: Record<string, string>
    excluded_attributes: string[]
    not_used_from_source: string[]
    not_used_reason: string
    training_data: Record<string, any>
    performance: Record<string, any>
    limitations: string[]
    controls: string[]
    behavioural_model: {
      name: string
      version: string
      model_type: string
      target: string
      horizon: string
      metrics: Record<string, any>
      features: string[]
      feature_labels: Record<string, string>
      excluded_attributes: string[]
      training_data: Record<string, any>
      limitations: string[]
      controls: string[]
    }
  }
  fairness: {
    underwriting: FairnessDoc
    behavioural: FairnessDoc
    methodology: string[]
  }
  data_quality: Array<{ check: string; status: string; detail: string }>
  reason_codes: Array<{ code: string; feature: string; label: string; adverse: string; favorable: string }>
  policy: {
    version: string
    defaults: Record<string, any>
    grade_bands: GradeBand[]
  }
}

export interface ModelCardResponse {
  generated_at: string
  model_card: GovernanceResponse['model_card']
  fairness: GovernanceResponse['fairness']
  policy: GovernanceResponse['policy']
  reason_codes: GovernanceResponse['reason_codes']
  underwriting_metrics: Record<string, any>
  underwriting_calibration: CalibrationPoint[]
  underwriting_feature_importance: FeatureImportance[]
  challengers: ChallengerRow[]
  score_scaling: Record<string, any>
  platt: { a: number; b: number }
}

/* ------------------------------------------------------------------ */
/* Client                                                              */
/* ------------------------------------------------------------------ */
export const api = {
  health: () => request<HealthResponse>('/api/health'),
  meta: () => request<MetaResponse>('/api/meta'),
  overview: () => request<OverviewResponse>('/api/overview'),
  decision: (payload: DecisionRequest) =>
    request<DecisionResponse>('/api/decision', { method: 'POST', body: JSON.stringify(payload) }),
  simulate: (payload: PolicyLevers) =>
    request<SimulationResponse>('/api/strategy/simulate', { method: 'POST', body: JSON.stringify(payload) }),
  sampleSize: (payload: ExperimentRequest) =>
    request<ExperimentResponse>('/api/experiments/sample-size', { method: 'POST', body: JSON.stringify(payload) }),
  collections: (query: CollectionsQuery = {}) => {
    const params = new URLSearchParams()
    if (query.segment) params.set('segment', query.segment)
    if (query.priority_band) params.set('priority_band', query.priority_band)
    params.set('limit', String(query.limit ?? 100))
    params.set('offset', String(query.offset ?? 0))
    return request<CollectionsResponse>(`/api/collections?${params.toString()}`)
  },
  monitoring: () => request<MonitoringResponse>('/api/monitoring'),
  governance: () => request<GovernanceResponse>('/api/governance'),
  modelCard: () => request<ModelCardResponse>('/api/model-card'),
}

/* ------------------------------------------------------------------ */
/* Raw request helper for the API Playground                           */
/* ------------------------------------------------------------------ */
export interface RawResponse {
  ok: boolean
  status: number
  statusText: string
  ms: number
  body: any
  raw: string
}

export async function rawRequest(method: string, path: string, body?: string): Promise<RawResponse> {
  const started = performance.now()
  const init: RequestInit = { method, headers: { Accept: 'application/json' } }
  if (body !== undefined && method !== 'GET') {
    init.body = body
    ;(init.headers as Record<string, string>)['Content-Type'] = 'application/json'
  }
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, init)
  } catch {
    return {
      ok: false,
      status: 0,
      statusText: 'Network error',
      ms: Math.round(performance.now() - started),
      body: null,
      raw: 'Could not reach the API. Is the FastAPI server running?',
    }
  }
  const raw = await res.text()
  const ms = Math.round(performance.now() - started)
  let parsed: any = raw
  try {
    parsed = raw ? JSON.parse(raw) : null
  } catch {
    /* plain text response */
  }
  return { ok: res.ok, status: res.status, statusText: res.statusText, ms, body: parsed, raw }
}
