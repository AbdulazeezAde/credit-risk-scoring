import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Info,
  ListChecks,
  RotateCcw,
  ScanSearch,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UserRoundCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react'
import { api, type DecisionRequest, type DecisionResponse, type MetaResponse } from '../lib/api'
import { useApi } from '../lib/useApi'
import { cx, fmtMoney, fmtPct } from '../lib/format'
import {
  Badge,
  Card,
  DECISION_STYLES,
  ErrorNote,
  GRADE_COLORS,
  KeyValue,
  Loading,
  Meter,
  PageHeader,
  ScoreScale,
  Toggle,
} from '../components/ui'

interface FormState {
  purpose: string
  loan_amount: number
  term_months: number
  annual_income: number
  employment_length: string
  home_ownership: string
  credit_history_years: number
  prior_default: boolean
  age_band: string
}

const DEFAULT_FORM: FormState = {
  purpose: 'PERSONAL',
  loan_amount: 12000,
  term_months: 36,
  annual_income: 72000,
  employment_length: '4',
  home_ownership: 'MORTGAGE',
  credit_history_years: 6,
  prior_default: false,
  age_band: '30-34',
}

const SCENARIOS: Array<{ id: string; name: string; hint: string; form: FormState }> = [
  { id: 'prime', name: 'Prime borrower', hint: 'Strong income, mortgage, clean file', form: DEFAULT_FORM },
  {
    id: 'thin',
    name: 'Thin file',
    hint: 'Short history, renter, early career',
    form: {
      purpose: 'EDUCATION',
      loan_amount: 8000,
      term_months: 36,
      annual_income: 38000,
      employment_length: '0.5',
      home_ownership: 'RENT',
      credit_history_years: 1,
      prior_default: false,
      age_band: '20-24',
    },
  },
  {
    id: 'stretched',
    name: 'Stretched affordability',
    hint: 'High LTI, debt consolidation',
    form: {
      purpose: 'DEBTCONSOLIDATION',
      loan_amount: 28000,
      term_months: 36,
      annual_income: 52000,
      employment_length: '3',
      home_ownership: 'RENT',
      credit_history_years: 4,
      prior_default: false,
      age_band: '25-29',
    },
  },
  {
    id: 'prior',
    name: 'Prior default',
    hint: 'Good score, prior default overlay',
    form: {
      purpose: 'PERSONAL',
      loan_amount: 9000,
      term_months: 36,
      annual_income: 60000,
      employment_length: '5',
      home_ownership: 'OWN',
      credit_history_years: 8,
      prior_default: true,
      age_band: '35-39',
    },
  },
  {
    id: 'venture',
    name: 'High-risk venture',
    hint: 'Large unsecured business-purpose loan',
    form: {
      purpose: 'VENTURE',
      loan_amount: 20000,
      term_months: 48,
      annual_income: 30000,
      employment_length: '1',
      home_ownership: 'RENT',
      credit_history_years: 2,
      prior_default: false,
      age_band: '25-29',
    },
  },
]

const FALLBACK_PURPOSES = [
  { id: 'DEBTCONSOLIDATION', label: 'Debt consolidation' },
  { id: 'EDUCATION', label: 'Education' },
  { id: 'HOMEIMPROVEMENT', label: 'Home improvement' },
  { id: 'MEDICAL', label: 'Medical' },
  { id: 'PERSONAL', label: 'Personal' },
  { id: 'VENTURE', label: 'Venture' },
]
const FALLBACK_HOMES = [
  { id: 'MORTGAGE', label: 'Mortgage holder' },
  { id: 'OWN', label: 'Homeowner' },
  { id: 'RENT', label: 'Renter' },
  { id: 'OTHER', label: 'Other' },
]
const FALLBACK_AGE_BANDS = ['20-24', '25-29', '30-34', '35-39', '40+']

function toRequest(form: FormState): DecisionRequest {
  const emp = form.employment_length.trim()
  return {
    purpose: form.purpose,
    loan_amount: Number(form.loan_amount),
    term_months: Number(form.term_months),
    annual_income: Number(form.annual_income),
    employment_length: emp === '' ? null : Number(emp),
    home_ownership: form.home_ownership,
    credit_history_years: Number(form.credit_history_years),
    prior_default: form.prior_default,
    age_band: form.age_band === '' ? null : form.age_band,
  }
}

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-[12.5px] font-medium text-ink">{label}</span>
        {hint && <span className="text-[11px] text-faint">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

function DecisionBanner({ result }: { result: DecisionResponse }) {
  const style = DECISION_STYLES[result.decision]
  const Icon = result.decision === 'APPROVE' ? CheckCircle2 : result.decision === 'REFER' ? UserRoundCheck : XCircle
  return (
    <Card className={cx('relative overflow-hidden p-6', style.border)}>
      <div className={cx('absolute inset-y-0 left-0 w-1.5', style.bg)} />
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-4">
          <span className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl', style.soft, style.text)}>
            <Icon className="h-6 w-6" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="eyebrow">Decision</span>
              <span className="num text-[11px] text-faint">{result.decision_id}</span>
            </div>
            <h2 className={cx('mt-1 font-display text-[2.1rem] leading-none', style.text)}>{result.decision_label}</h2>
            <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted">{result.decision_summary}</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 md:flex-col md:items-end">
          <Badge tone="outline">{result.model.name.split('—')[0].trim()} v{result.model.version}</Badge>
          <Badge tone="outline">Policy {result.policy.version}</Badge>
          <span className="num text-[11px] text-faint">
            {new Date(result.created_at).toLocaleString('en-US', {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>
      </div>
    </Card>
  )
}

function ReasonList({
  items,
  direction,
  maxImpact,
}: {
  items: DecisionResponse['reason_codes']['adverse']
  direction: 'adverse' | 'favorable'
  maxImpact: number
}) {
  const adverse = direction === 'adverse'
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-muted">
        {adverse
          ? 'No adverse reason codes — every model driver was favourable or neutral for this application.'
          : 'No positive reason codes were material for this application.'}
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const width = Math.max(6, (Math.abs(item.impact_points) / Math.max(maxImpact, 1)) * 100)
        return (
          <div key={item.code} className="rounded-2xl border border-line/80 bg-canvas/40 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="num rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-faint ring-1 ring-line">
                    {item.code}
                  </span>
                  <span className="text-[13.5px] font-semibold text-ink">{item.title}</span>
                </div>
                <div className="mt-1 text-[12px] text-muted">{item.detail}</div>
              </div>
              <span
                className={cx(
                  'num shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold',
                  adverse ? 'bg-[#FBEAE8] text-[#8F2E26]' : 'bg-brand-light text-brand-dark',
                )}
              >
                {item.impact_points > 0 ? '+' : '−'}
                {Math.abs(item.impact_points).toFixed(1)} pts
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-line/60">
              <div
                className={cx('h-1.5 rounded-full transition-all duration-500', adverse ? 'bg-danger' : 'bg-brand')}
                style={{ width: `${width}%` }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default function DecisionStudio() {
  const metaState = useApi<MetaResponse>(api.meta, [])
  const meta = metaState.data
  const [form, setForm] = useState<FormState>(DEFAULT_FORM)
  const [result, setResult] = useState<DecisionResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeScenario, setActiveScenario] = useState<string | null>('prime')
  const didInit = useRef(false)

  const runDecision = async (nextForm: FormState) => {
    setLoading(true)
    setError(null)
    try {
      const response = await api.decision(toRequest(nextForm))
      setResult(response)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision request failed')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (didInit.current) return
    didInit.current = true
    void runDecision(DEFAULT_FORM)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setActiveScenario(null)
  }

  const applyScenario = (scenario: (typeof SCENARIOS)[number]) => {
    setForm(scenario.form)
    setActiveScenario(scenario.id)
    void runDecision(scenario.form)
  }

  const reset = () => {
    setForm(DEFAULT_FORM)
    setActiveScenario('prime')
    void runDecision(DEFAULT_FORM)
  }

  const purposes = meta?.product.purposes ?? FALLBACK_PURPOSES
  const homes = meta?.product.home_ownership ?? FALLBACK_HOMES
  const ageBands = meta?.product.age_bands ?? FALLBACK_AGE_BANDS
  const terms = meta?.product.terms ?? [24, 36, 48, 60]
  const minLoan = meta?.product.min_loan ?? 500
  const maxLoan = meta?.product.max_loan ?? 35000

  const lti = form.annual_income > 0 ? form.loan_amount / form.annual_income : 0
  const ltiTone = lti > 0.6 ? 'text-danger' : lti > 0.4 ? 'text-warn' : 'text-brand'
  const ltiStatus = lti > 0.6 ? 'Above hard cap' : lti > 0.4 ? 'Above overlay' : 'Within overlay'

  const maxImpact = result
    ? Math.max(
        1,
        ...result.reason_codes.adverse.map((item) => Math.abs(item.impact_points)),
        ...result.reason_codes.positive.map((item) => Math.abs(item.impact_points)),
      )
    : 1

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Workspace"
        title="Decision Studio"
        description="Score an application in real time with the champion PD model, apply the policy overlay, and see the exact reason codes behind the decision."
        actions={
          <Badge tone="green">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" /> Live inference
          </Badge>
        }
      />

      <Card className="p-6">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void runDecision(form)
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
            <div className="shrink-0">
              <div className="eyebrow">Application</div>
              <h2 className="mt-1.5 font-display text-[1.55rem] leading-tight text-ink">Applicant details</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-0.5 text-[11px] font-medium text-faint">Try a scenario</span>
              {SCENARIOS.map((scenario) => (
                <button
                  key={scenario.id}
                  type="button"
                  title={scenario.hint}
                  onClick={() => applyScenario(scenario)}
                  className={cx(
                    'chip border',
                    activeScenario === scenario.id
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-white text-muted hover:border-brand/40 hover:text-ink',
                  )}
                >
                  {scenario.name}
                </button>
              ))}
              <span className="mx-1 hidden h-5 w-px bg-line sm:inline-block" />
              <button type="button" onClick={reset} className="btn-ghost !px-3 !py-1.5 text-xs">
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-x-4 gap-y-4 border-t border-line/70 pt-5 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Loan purpose">
              <select className="select" value={form.purpose} onChange={(e) => update('purpose', e.target.value)}>
                {purposes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Home ownership">
              <select
                className="select"
                value={form.home_ownership}
                onChange={(e) => update('home_ownership', e.target.value)}
              >
                {homes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Annual income" hint="Gross, USD">
              <input
                type="number"
                className="input num"
                min={4000}
                max={6000000}
                step={1000}
                value={form.annual_income}
                onChange={(e) => update('annual_income', Number(e.target.value))}
              />
            </Field>
            <Field label="Term">
              <div className="grid h-[42px] grid-cols-4 gap-1.5 rounded-xl bg-canvas p-1">
                {terms.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => update('term_months', term)}
                    className={cx(
                      'num flex h-full items-center justify-center rounded-lg px-1 text-[12.5px] font-semibold transition',
                      form.term_months === term ? 'bg-forest-900 text-white shadow-sm' : 'text-muted hover:text-ink',
                    )}
                  >
                    {term}m
                  </button>
                ))}
              </div>
            </Field>

            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-[12.5px] font-medium text-ink">Requested loan amount</span>
                <span className="num text-[12.5px] font-semibold text-ink">{fmtMoney(form.loan_amount)}</span>
              </div>
              <input
                type="range"
                className="range"
                min={minLoan}
                max={maxLoan}
                step={500}
                value={Math.min(maxLoan, Math.max(minLoan, form.loan_amount || minLoan))}
                onChange={(e) => update('loan_amount', Number(e.target.value))}
                style={{ ['--fill' as string]: `${((Math.min(maxLoan, Math.max(minLoan, form.loan_amount)) - minLoan) / (maxLoan - minLoan)) * 100}%` }}
              />
              <div className="mt-2 flex items-center justify-between text-[11px] text-faint">
                <span className="num">{fmtMoney(minLoan)}</span>
                <span className="num">{fmtMoney(maxLoan)}</span>
              </div>
            </div>

            <Field label="Employment tenure" hint="Years · blank = unknown">
              <input
                type="number"
                className="input num"
                min={0}
                max={60}
                step={0.5}
                placeholder="Not provided"
                value={form.employment_length}
                onChange={(e) => update('employment_length', e.target.value)}
              />
            </Field>
            <Field label="Credit history" hint="Years">
              <input
                type="number"
                className="input num"
                min={0}
                max={50}
                step={1}
                value={form.credit_history_years}
                onChange={(e) => update('credit_history_years', Number(e.target.value))}
              />
            </Field>

            <Field label="Age band" hint="Monitoring only">
              <select className="select" value={form.age_band} onChange={(e) => update('age_band', e.target.value)}>
                <option value="">Not provided</option>
                {ageBands.map((band) => (
                  <option key={band} value={band}>
                    {band}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Loan-to-income" hint="40% overlay · 60% hard">
              <div className="flex h-[42px] items-center justify-between gap-2 rounded-xl bg-canvas px-3.5">
                <span className={cx('text-[11.5px] font-medium', ltiTone)}>{ltiStatus}</span>
                <span className={cx('num text-[15px] font-semibold', ltiTone)}>{fmtPct(lti)}</span>
              </div>
            </Field>
            <div className="flex items-center rounded-2xl border border-line bg-canvas/50 px-4 py-3 sm:col-span-2">
              <Toggle
                checked={form.prior_default}
                onChange={(value) => update('prior_default', value)}
                label="Prior default on file"
                hint="Model input and policy overlay. Under the baseline policy a prior default is not eligible for auto-approval."
              />
            </div>
          </div>

          {error && (
            <div className="mt-4">
              <ErrorNote message={error} onRetry={() => void runDecision(form)} />
            </div>
          )}

          <div className="mt-5 flex flex-col gap-3 border-t border-line/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex max-w-2xl items-start gap-1.5 text-[11px] leading-relaxed text-faint">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Age band is never sent to the model. It is attached to the decision payload for fair-lending monitoring
              only.
            </p>
            <button type="submit" className="btn-primary shrink-0 !px-5" disabled={loading}>
              {loading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Scoring application…
                </>
              ) : (
                <>
                  <ScanSearch className="h-4 w-4" /> Run decision
                </>
              )}
            </button>
          </div>
        </form>
      </Card>

      {!result && loading && (
        <Card className="mt-5 p-6">
          <Loading label="Running the champion model and policy overlay…" />
        </Card>
      )}
      {!result && !loading && !error && (
        <Card className="mt-5 flex flex-col items-center justify-center p-12 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-light text-brand-dark">
            <ScanSearch className="h-7 w-7" />
          </span>
          <h2 className="mt-4 font-display text-2xl text-ink">No decision yet</h2>
          <p className="mt-1.5 max-w-sm text-sm text-muted">
            Fill in the application and run a decision to see the score, pricing, affordability and reason codes.
          </p>
        </Card>
      )}

      {result && (
        <div className={cx('mt-5 space-y-5 transition-opacity', loading && 'opacity-60')}>
          <DecisionBanner result={result} />

          {/* Score + pricing */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            <Card className="p-6 lg:col-span-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="eyebrow">Risk score</div>
                  <div className="mt-2 flex items-end gap-3">
                    <span className="num font-display text-[4.2rem] leading-[0.85] tracking-tight text-ink">
                      {result.score}
                    </span>
                    <div className="pb-1.5">
                      <div className="text-[12px] text-faint">out of 850</div>
                      <div className="mt-0.5 text-[13px] font-medium text-ink">{result.risk_profile}</div>
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div
                    className="ml-auto flex h-12 w-12 items-center justify-center rounded-2xl text-lg font-bold text-white"
                    style={{ background: GRADE_COLORS[result.grade] }}
                  >
                    {result.grade}
                  </div>
                  <div className="mt-1.5 text-[11px] text-faint">Grade {result.grade}</div>
                </div>
              </div>

              <div className="mt-5">
                <ScoreScale score={result.score} min={result.score_range.min} max={result.score_range.max} />
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3">
                <div className="rounded-2xl bg-canvas px-3.5 py-3">
                  <div className="text-[11px] text-faint">Calibrated PD</div>
                  <div className="num mt-1 text-lg font-semibold text-ink">{result.pd_percent.toFixed(2)}%</div>
                </div>
                <div className="rounded-2xl bg-canvas px-3.5 py-3">
                  <div className="text-[11px] text-faint">Grade APR</div>
                  <div className="num mt-1 text-lg font-semibold text-ink">{result.pricing.apr_percent.toFixed(2)}%</div>
                </div>
                <div className="rounded-2xl bg-canvas px-3.5 py-3">
                  <div className="text-[11px] text-faint">Risk profile</div>
                  <div className="mt-1 text-[13px] font-semibold leading-tight text-ink">{result.risk_profile}</div>
                </div>
              </div>
              <p className="mt-3 text-[11.5px] leading-relaxed text-faint">{result.risk_profile_description}</p>
            </Card>

            <Card className="flex flex-col p-6 lg:col-span-2">
              <div className="flex items-center justify-between">
                <div className="eyebrow">Pricing & offer</div>
                <Wallet className="h-4 w-4 text-faint" />
              </div>
              <div className="mt-3">
                <div className="text-[11.5px] text-faint">
                  {result.decision === 'APPROVE'
                    ? 'Approved amount'
                    : result.decision === 'REFER'
                      ? 'Indicative amount if approved'
                      : 'Requested amount'}
                </div>
                <div className="num mt-0.5 text-[2rem] font-semibold leading-none tracking-tight text-ink">
                  {result.decision === 'APPROVE'
                    ? fmtMoney(result.offer.approved_amount)
                    : result.decision === 'REFER'
                      ? result.offer.recommended_amount > 0
                        ? fmtMoney(result.offer.recommended_amount)
                        : '—'
                      : fmtMoney(result.offer.requested_amount)}
                </div>
                {result.decision === 'REFER' && result.offer.recommended_amount > 0 && (
                  <div className="mt-1 text-[11.5px] text-muted">
                    Reduced from {fmtMoney(result.offer.requested_amount)} to fit the overlay caps.
                  </div>
                )}
                {result.decision === 'REFER' && result.offer.recommended_amount === 0 && (
                  <div className="mt-1 text-[11.5px] text-muted">No exposure fits the affordability caps.</div>
                )}
              </div>

              <dl className="mt-4 divide-y divide-line/70">
                <KeyValue label="APR" value={`${result.pricing.apr_percent.toFixed(2)}%`} mono />
                <KeyValue label="Term" value={`${result.pricing.term_months} months`} mono />
                <KeyValue
                  label={result.decision === 'REFER' ? 'Indicative monthly payment' : 'Monthly payment'}
                  value={fmtMoney(
                    result.decision === 'REFER'
                      ? result.pricing.monthly_payment_on_recommended
                      : result.pricing.monthly_payment,
                    { cents: true },
                  )}
                  mono
                />
                <KeyValue label="Max affordable" value={fmtMoney(result.offer.max_affordable_amount)} mono />
              </dl>

              <div className="mt-auto pt-4">
                <div className="rounded-2xl bg-canvas px-4 py-3 text-[11.5px] leading-relaxed text-muted">
                  {result.decision === 'APPROVE'
                    ? 'Priced from the grade grid. Final offer subject to verification and fraud checks.'
                    : result.decision === 'REFER'
                      ? 'A human underwriter reviews the application and may approve the indicative amount.'
                      : 'No offer is made. The applicant can request a decline letter with reason codes.'}
                </div>
              </div>
            </Card>
          </div>

          {/* Affordability + unit economics */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Affordability */}
            <Card className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="eyebrow">Affordability</div>
                  <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Can they repay?</h3>
                </div>
                <Badge tone="outline">Overlay and hard caps shown as ticks</Badge>
              </div>

              <div className="mt-5 space-y-5">
                {(() => {
                  const a = result.affordability
                  const ltiTone = a.loan_to_income > a.caps.lti_hard ? 'red' : a.loan_to_income > a.caps.lti_overlay ? 'amber' : 'brand'
                  const ptiTone = a.payment_to_income > a.caps.pti_hard ? 'red' : a.payment_to_income > a.caps.pti_overlay ? 'amber' : 'brand'
                  const stressTone = a.stressed_payment_to_income > a.caps.pti_hard ? 'red' : a.stressed_payment_to_income > a.caps.pti_overlay ? 'amber' : 'brand'
                  return (
                    <>
                      <div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[13px]">
                          <span className="font-medium text-ink">Loan-to-income</span>
                          <span className="num text-muted">
                            <span className="font-semibold text-ink">{fmtPct(a.loan_to_income)}</span> vs 40% overlay · 60% hard
                          </span>
                        </div>
                        <div className="mt-2">
                          <Meter value={a.loan_to_income} max={a.caps.lti_hard} tone={ltiTone} marker={a.caps.lti_overlay} />
                        </div>
                      </div>
                      <div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[13px]">
                          <span className="font-medium text-ink">Payment-to-income</span>
                          <span className="num text-muted">
                            <span className="font-semibold text-ink">{fmtPct(a.payment_to_income)}</span> vs 20% overlay · 35% hard
                          </span>
                        </div>
                        <div className="mt-2">
                          <Meter value={a.payment_to_income} max={a.caps.pti_hard} tone={ptiTone} marker={a.caps.pti_overlay} />
                        </div>
                      </div>
                      <div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[13px]">
                          <span className="font-medium text-ink">Stressed PTI (+3 pp APR)</span>
                          <span className="num text-muted">
                            <span className="font-semibold text-ink">{fmtPct(a.stressed_payment_to_income)}</span> at{' '}
                            {fmtPct(a.stressed_apr)} APR
                          </span>
                        </div>
                        <div className="mt-2">
                          <Meter value={a.stressed_payment_to_income} max={a.caps.pti_hard} tone={stressTone} marker={a.caps.pti_overlay} />
                        </div>
                      </div>
                    </>
                  )
                })()}
              </div>

              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-line pt-5 sm:grid-cols-3">
                <div className="rounded-2xl bg-canvas px-4 py-3">
                  <div className="text-[11px] text-faint">Gross monthly income</div>
                  <div className="num mt-1 text-[15px] font-semibold text-ink">{fmtMoney(result.affordability.monthly_income)}</div>
                </div>
                <div className="rounded-2xl bg-canvas px-4 py-3">
                  <div className="text-[11px] text-faint">Residual income</div>
                  <div className="num mt-1 text-[15px] font-semibold text-ink">{fmtMoney(result.affordability.residual_income)}</div>
                </div>
                <div className="rounded-2xl bg-canvas px-4 py-3">
                  <div className="text-[11px] text-faint">Stressed payment</div>
                  <div className="num mt-1 text-[15px] font-semibold text-ink">
                    {fmtMoney(result.affordability.stressed_monthly_payment, { cents: true })}
                  </div>
                </div>
              </div>
            </Card>

            {/* Unit economics */}
            <Card className="flex flex-col p-6">
              <div className="flex items-center justify-between">
                <div>
                  <div className="eyebrow">Unit economics</div>
                  <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Expected profit</h3>
                </div>
                <span
                  className={cx(
                    'flex h-9 w-9 items-center justify-center rounded-xl',
                    result.economics.expected_profit >= 0 ? 'bg-brand-light text-brand-dark' : 'bg-[#FBEAE8] text-[#8F2E26]',
                  )}
                >
                  {result.economics.expected_profit >= 0 ? (
                    <TrendingUp className="h-[18px] w-[18px]" />
                  ) : (
                    <TrendingDown className="h-[18px] w-[18px]" />
                  )}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1.5 rounded-2xl bg-canvas px-4 py-4">
                <div>
                  <div className="text-[11px] text-faint">Expected profit</div>
                  <div
                    className={cx(
                      'num mt-1.5 text-[2rem] font-semibold leading-none tracking-tight',
                      result.economics.expected_profit >= 0 ? 'text-ink' : 'text-danger',
                    )}
                  >
                    {fmtMoney(result.economics.expected_profit, { cents: true })}
                  </div>
                </div>
                <div className="num pb-0.5 text-[12px] text-muted">
                  {fmtPct(result.economics.expected_profit_rate, 2)} of {fmtMoney(result.economics.basis_amount)}
                </div>
              </div>

              <dl className="mt-4 flex-1 space-y-2.5 text-[13px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Interest income</dt>
                  <dd className="num font-medium text-ink">{fmtMoney(result.economics.interest_income, { cents: true })}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Funding cost</dt>
                  <dd className="num font-medium text-muted">−{fmtMoney(result.economics.funding_cost, { cents: true })}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Servicing cost</dt>
                  <dd className="num font-medium text-muted">−{fmtMoney(result.economics.servicing_cost, { cents: true })}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">
                    Expected loss · PD {result.pd_percent.toFixed(2)}% × LGD {fmtPct(result.economics.lgd, 0)}
                  </dt>
                  <dd className="num font-medium text-muted">−{fmtMoney(result.economics.expected_loss, { cents: true })}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-line pt-2.5">
                  <dt className="font-semibold text-ink">Expected profit</dt>
                  <dd
                    className={cx(
                      'num font-bold',
                      result.economics.expected_profit >= 0 ? 'text-brand-dark' : 'text-danger',
                    )}
                  >
                    {fmtMoney(result.economics.expected_profit, { cents: true })}
                  </dd>
                </div>
              </dl>

              <p className="mt-3 text-[11.5px] leading-relaxed text-faint">{result.economics.note}</p>
            </Card>

          </div>

          {/* Reason codes */}
          <Card className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="eyebrow">Explainability</div>
                <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Reason codes</h3>
                <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">
                  Exact TreeSHAP contributions, scaled by the Platt slope and converted to score points. Adverse
                  reasons are the largest risk-increasing drivers; positive reasons are the strongest mitigants.
                </p>
              </div>
              <Badge tone="outline">
                <Sparkles className="h-3 w-3" /> Additive in log-odds
              </Badge>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div>
                <div className="mb-2.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.1em] text-[#8F2E26]">
                  <span className="h-2 w-2 rounded-full bg-danger" /> Adverse action reasons
                </div>
                <ReasonList items={result.reason_codes.adverse} direction="adverse" maxImpact={maxImpact} />
              </div>
              <div>
                <div className="mb-2.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.1em] text-brand-dark">
                  <span className="h-2 w-2 rounded-full bg-brand" /> Positive factors
                </div>
                <ReasonList items={result.reason_codes.positive} direction="favorable" maxImpact={maxImpact} />
              </div>
            </div>
          </Card>

          {/* Decision trace */}
          <Card className="p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="eyebrow">Policy overlay</div>
                <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Decision trace</h3>
              </div>
              <ListChecks className="h-5 w-5 text-faint" />
            </div>
            <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {result.decision_trace.map((rule) => {
                const icon =
                  rule.status === 'pass' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : rule.status === 'refer' ? (
                    <AlertCircle className="h-3.5 w-3.5" />
                  ) : (
                    <X className="h-3.5 w-3.5" />
                  )
                const tone =
                  rule.status === 'pass'
                    ? 'bg-brand-light text-brand-dark'
                    : rule.status === 'refer'
                      ? 'bg-[#FBF3E2] text-[#8A5D0F]'
                      : 'bg-[#FBEAE8] text-[#8F2E26]'
                return (
                  <div key={rule.id} className="flex items-start gap-3 rounded-2xl border border-line/80 px-4 py-3">
                    <span className={cx('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full', tone)}>
                      {icon}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold text-ink">{rule.rule}</span>
                        <span
                          className={cx(
                            'rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide',
                            tone,
                          )}
                        >
                          {rule.status}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[12px] leading-relaxed text-muted">{rule.detail}</div>
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="mt-4 rounded-2xl bg-canvas px-4 py-3 text-[11.5px] leading-relaxed text-muted">
              <strong className="font-semibold text-ink">Monitoring note.</strong> {result.monitoring.note}
              {result.monitoring.age_band ? ` Age band on this application: ${result.monitoring.age_band}.` : ''}
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
