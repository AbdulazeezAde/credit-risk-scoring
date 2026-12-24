import { useMemo, useState } from 'react'
import {
  Check,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Play,
  RotateCcw,
  Terminal,
} from 'lucide-react'
import { rawRequest, type RawResponse } from '../lib/api'
import { cx } from '../lib/format'
import { Badge, Card, PageHeader } from '../components/ui'

interface Endpoint {
  id: string
  method: 'GET' | 'POST'
  path: string
  title: string
  description: string
  body?: Record<string, unknown>
  hasBody: boolean
}

const ENDPOINTS: Endpoint[] = [
  {
    id: 'health',
    method: 'GET',
    path: '/api/health',
    title: 'Health check',
    description: 'Liveness, loaded artifact versions and dataset sizes.',
    hasBody: false,
  },
  {
    id: 'meta',
    method: 'GET',
    path: '/api/meta',
    title: 'Metadata & presets',
    description: 'Product parameters, grade grid, policy levers and named strategy presets.',
    hasBody: false,
  },
  {
    id: 'overview',
    method: 'GET',
    path: '/api/overview',
    title: 'Portfolio overview',
    description: 'Headline KPIs, decision mix, grade mix, policy frontier, fairness and recent decisions.',
    hasBody: false,
  },
  {
    id: 'decision',
    method: 'POST',
    path: '/api/decision',
    title: 'Real-time credit decision',
    description: 'Scores one application, applies the policy overlay and returns reason codes, affordability and economics.',
    hasBody: true,
    body: {
      purpose: 'PERSONAL',
      loan_amount: 12000,
      term_months: 36,
      annual_income: 72000,
      employment_length: 4,
      home_ownership: 'MORTGAGE',
      credit_history_years: 6,
      prior_default: false,
      age_band: '30-34',
    },
  },
  {
    id: 'behavioural',
    method: 'POST',
    path: '/api/behavioural/score',
    title: 'Behavioural score',
    description: 'Scores a credit-card account for next-month default using recent repayment and utilisation behaviour.',
    hasBody: true,
    body: {
      limit_bal: 50000,
      utilization: 0.45,
      avg_utilization: 0.42,
      pay_0: 0,
      max_delinquency: 0,
      delinquent_months: 0,
      pay_to_bill_6m: 0.07,
      payment_ratio_1: 0.08,
      bill_amount_1: 42000,
      pay_amount_1: 3000,
    },
  },
  {
    id: 'simulate',
    method: 'POST',
    path: '/api/strategy/simulate',
    title: 'Strategy simulation',
    description: 'Replays the holdout portfolio under a policy and returns headline metrics, grade/purpose tables and the cutoff frontier.',
    hasBody: true,
    body: {
      approve_cutoff: 620,
      review_floor: 580,
      max_lti: 0.5,
      max_pti: 0.25,
      auto_decline_prior_default: false,
    },
  },
  {
    id: 'experiments',
    method: 'POST',
    path: '/api/experiments/sample-size',
    title: 'Experiment sample size',
    description: 'Two-sided two-proportion sample-size calculation with Bonferroni adjustment for multiple challengers.',
    hasBody: true,
    body: {
      baseline_rate: 0.5259,
      mde_relative: 0.05,
      alpha: 0.05,
      power: 0.8,
      daily_traffic: 1500,
      variants: 2,
    },
  },
  {
    id: 'collections',
    method: 'GET',
    path: '/api/collections?limit=10&offset=0',
    title: 'Collections queue',
    description: 'Prioritised contact queue. Filter with segment (early_intervention | collections | recovery | retention) and priority_band (P1–P4).',
    hasBody: false,
  },
  {
    id: 'monitoring',
    method: 'GET',
    path: '/api/monitoring',
    title: 'Monitoring pack',
    description: 'Discrimination, calibration, score distribution, PSI, feature importance, fairness, challengers and live checks.',
    hasBody: false,
  },
  {
    id: 'governance',
    method: 'GET',
    path: '/api/governance',
    title: 'Governance pack',
    description: 'Model card, fairness methodology, data-quality checks, reason code library and policy documentation.',
    hasBody: false,
  },
  {
    id: 'model-card',
    method: 'GET',
    path: '/api/model-card',
    title: 'Compact model card',
    description: 'Model card plus calibration table, importance, challengers, score scaling and Platt parameters.',
    hasBody: false,
  },
]

function pretty(value: unknown): string {
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2)
    } catch {
      return value
    }
  }
  return JSON.stringify(value, null, 2)
}

function statusTone(status: number): string {
  if (status >= 200 && status < 300) return 'bg-brand-light text-brand-dark'
  if (status >= 400 && status < 500) return 'bg-[#FBF3E2] text-[#8A5D0F]'
  return 'bg-[#FBEAE8] text-[#8F2E26]'
}

export default function ApiPlayground() {
  const [selectedId, setSelectedId] = useState<string>('decision')
  const selected = useMemo(() => ENDPOINTS.find((item) => item.id === selectedId) ?? ENDPOINTS[0], [selectedId])
  const [bodies, setBodies] = useState<Record<string, string>>(() =>
    Object.fromEntries(ENDPOINTS.map((item) => [item.id, item.body ? JSON.stringify(item.body, null, 2) : ''])),
  )
  const [pathOverrides, setPathOverrides] = useState<Record<string, string>>({})
  const [response, setResponse] = useState<RawResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)

  const currentPath = pathOverrides[selected.id] ?? selected.path
  const currentBody = bodies[selected.id] ?? ''

  const select = (id: string) => {
    setSelectedId(id)
    setResponse(null)
    setError(null)
  }

  const send = async () => {
    setError(null)
    setSending(true)
    try {
      let body: string | undefined
      if (selected.hasBody) {
        if (!currentBody.trim()) {
          setError('Request body is empty. Provide a JSON object.')
          setSending(false)
          return
        }
        try {
          JSON.parse(currentBody)
        } catch (parseError) {
          setError(`Request body is not valid JSON: ${parseError instanceof Error ? parseError.message : 'parse error'}`)
          setSending(false)
          return
        }
        body = currentBody
      }
      const result = await rawRequest(selected.method, currentPath, body)
      setResponse(result)
    } finally {
      setSending(false)
    }
  }

  const copyResponse = async () => {
    if (!response) return
    try {
      await navigator.clipboard.writeText(pretty(response.body))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  const resetBody = () => {
    setBodies((prev) => ({ ...prev, [selected.id]: selected.body ? JSON.stringify(selected.body, null, 2) : '' }))
    setPathOverrides((prev) => ({ ...prev, [selected.id]: selected.path }))
  }

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Assurance"
        title="API Playground"
        description="The dashboard is only a client. Every number in Beacon comes from the FastAPI service below — send a request and inspect the real response, with no mocks."
        actions={
          <a href="/docs" target="_blank" rel="noreferrer" className="btn-ghost">
            <Code2 className="h-4 w-4" /> Swagger / OpenAPI
          </a>
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Endpoint list */}
        <Card className="overflow-hidden xl:col-span-4">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-brand" />
              <span className="text-[13px] font-semibold text-ink">Endpoints</span>
            </div>
            <Badge tone="outline">{ENDPOINTS.length}</Badge>
          </div>
          <div className="max-h-[640px] overflow-y-auto p-2">
            {ENDPOINTS.map((endpoint) => {
              const active = endpoint.id === selected.id
              return (
                <button
                  key={endpoint.id}
                  type="button"
                  onClick={() => select(endpoint.id)}
                  className={cx(
                    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition',
                    active ? 'bg-brand-light' : 'hover:bg-canvas',
                  )}
                >
                  <span
                    className={cx(
                      'num w-12 shrink-0 rounded-md px-1.5 py-1 text-center text-[10px] font-bold',
                      endpoint.method === 'GET' ? 'bg-[#E6F2EE] text-brand-dark' : 'bg-[#EEF0FB] text-[#3F4B9E]',
                    )}
                  >
                    {endpoint.method}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block truncate text-[13px] font-semibold', active ? 'text-brand-dark' : 'text-ink')}>
                      {endpoint.title}
                    </span>
                    <span className="num block truncate text-[11px] text-faint">{endpoint.path}</span>
                  </span>
                  <ChevronRight className={cx('h-4 w-4 shrink-0', active ? 'text-brand' : 'text-line')} />
                </button>
              )
            })}
          </div>
        </Card>

        {/* Request */}
        <div className="space-y-5 xl:col-span-8">
          <Card className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="eyebrow">Request</div>
                <h2 className="mt-1.5 font-display text-[1.55rem] leading-tight text-ink">{selected.title}</h2>
                <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">{selected.description}</p>
              </div>
              <button type="button" onClick={resetBody} className="btn-ghost !px-3 !py-2 text-xs">
                <RotateCcw className="h-3.5 w-3.5" /> Reset example
              </button>
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <span
                className={cx(
                  'num inline-flex items-center justify-center rounded-xl px-3.5 py-2.5 text-[12px] font-bold',
                  selected.method === 'GET' ? 'bg-brand-light text-brand-dark' : 'bg-[#EEF0FB] text-[#3F4B9E]',
                )}
              >
                {selected.method}
              </span>
              <input
                className="input num flex-1 !text-[13px]"
                value={currentPath}
                onChange={(event) => setPathOverrides((prev) => ({ ...prev, [selected.id]: event.target.value }))}
                spellCheck={false}
                aria-label="Request path"
              />
              <button type="button" className="btn-primary sm:w-auto" onClick={() => void send()} disabled={sending}>
                {sending ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Sending…
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" /> Send request
                  </>
                )}
              </button>
            </div>

            {selected.hasBody && (
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[12px] font-medium text-ink">JSON body</span>
                  <span className="text-[11px] text-faint">Editable · validated before sending</span>
                </div>
                <textarea
                  className="num h-[260px] w-full resize-y rounded-2xl border border-line bg-forest-950 p-4 text-[12.5px] leading-relaxed text-[#DDE8E2] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
                  value={currentBody}
                  onChange={(event) => setBodies((prev) => ({ ...prev, [selected.id]: event.target.value }))}
                  spellCheck={false}
                />
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-2xl border border-danger/20 bg-[#FBEAE8] px-4 py-3 text-[12.5px] text-[#8F2E26]">
                {error}
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
              <div className="flex items-center gap-2">
                <div className="eyebrow">Response</div>
                {response && (
                  <>
                    <span className={cx('num rounded-full px-2.5 py-1 text-[11px] font-bold', statusTone(response.status))}>
                      {response.status || 'ERR'} {response.statusText}
                    </span>
                    <span className="num flex items-center gap-1 text-[11.5px] text-faint">
                      <Clock className="h-3.5 w-3.5" /> {response.ms} ms
                    </span>
                  </>
                )}
              </div>
              {response && (
                <button type="button" onClick={() => void copyResponse()} className="btn-ghost !px-3 !py-1.5 text-xs">
                  {copied ? <Check className="h-3.5 w-3.5 text-brand" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy JSON'}
                </button>
              )}
            </div>
            {response ? (
              <pre className="max-h-[560px] overflow-auto bg-forest-950 p-5 text-[12px] leading-relaxed text-[#DDE8E2]">
                {pretty(response.body)}
              </pre>
            ) : (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-canvas text-faint">
                  <Play className="h-5 w-5" />
                </span>
                <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-muted">
                  Pick an endpoint, optionally edit the payload, and hit <strong className="text-ink">Send request</strong>.
                  The response is shown verbatim.
                </p>
              </div>
            )}
          </Card>

          <Card className="p-6">
            <div className="eyebrow">Quick reference</div>
            <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 text-[12.5px] leading-relaxed text-muted sm:grid-cols-2">
              <p>
                <strong className="font-semibold text-ink">Live decisions</strong> are appended to an in-memory audit feed
                (last 12) kept for the demo session.
              </p>
              <p>
                <strong className="font-semibold text-ink">Strategy simulations</strong> are cached by lever tuple on the
                server, so repeated edits in Strategy Lab return instantly.
              </p>
              <p>
                <strong className="font-semibold text-ink">State is demo-only.</strong> A restart resets the recent
                decision feed; no customer data is stored.
              </p>
              <p>
                <strong className="font-semibold text-ink">Validation errors</strong> return HTTP 422 with FastAPI's
                standard detail array; the playground surfaces the raw body.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
