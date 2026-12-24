import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Beaker,
  CalendarClock,
  FlaskConical,
  Info,
  SlidersHorizontal,
  Users,
} from 'lucide-react'
import {
  api,
  type ExperimentRequest,
  type ExperimentResponse,
  type PolicyLevers,
  type SimulationResponse,
} from '../lib/api'
import { useApi } from '../lib/useApi'
import { cx, fmtCompactMoney, fmtMoney, fmtNum, fmtPct } from '../lib/format'
import {
  Badge,
  Card,
  ChartTooltip,
  ErrorNote,
  GRADE_COLORS,
  Loading,
  PageHeader,
  Toggle,
} from '../components/ui'

const BASELINE_POLICY: PolicyLevers = {
  approve_cutoff: 640,
  review_floor: 600,
  max_lti: 0.4,
  max_pti: 0.2,
  auto_decline_prior_default: true,
}

function SliderRow({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
  hint,
}: {
  label: string
  value: number
  display: string
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  hint?: string
}) {
  const fill = ((value - min) / (max - min)) * 100
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-[12.5px] font-medium text-ink">{label}</span>
        <span className="num rounded-lg bg-canvas px-2 py-0.5 text-[12.5px] font-semibold text-ink">{display}</span>
      </div>
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ ['--fill' as string]: `${fill}%` }}
      />
      <div className="mt-1 flex justify-between text-[10.5px] text-faint">
        <span className="num">{min}</span>
        {hint && <span>{hint}</span>}
        <span className="num">{max}</span>
      </div>
    </div>
  )
}

export default function StrategyLab() {
  const metaState = useApi(api.meta, [])
  const presets = metaState.data?.policy.presets ?? []
  const [policy, setPolicy] = useState<PolicyLevers>(BASELINE_POLICY)
  const [activePreset, setActivePreset] = useState<string | null>('balanced')
  const [sim, setSim] = useState<SimulationResponse | null>(null)
  const [simLoading, setSimLoading] = useState(true)
  const [simError, setSimError] = useState<string | null>(null)
  const requestSeq = useRef(0)

  useEffect(() => {
    const seq = ++requestSeq.current
    setSimLoading(true)
    setSimError(null)
    const handle = window.setTimeout(() => {
      api
        .simulate(policy)
        .then((data) => {
          if (seq === requestSeq.current) {
            setSim(data)
            setSimLoading(false)
          }
        })
        .catch((err: unknown) => {
          if (seq === requestSeq.current) {
            setSimError(err instanceof Error ? err.message : 'Simulation failed')
            setSimLoading(false)
          }
        })
    }, 220)
    return () => window.clearTimeout(handle)
  }, [policy])

  const updatePolicy = (patch: Partial<PolicyLevers>) => {
    setPolicy((prev) => {
      const next = { ...prev, ...patch }
      if (next.review_floor > next.approve_cutoff) {
        if (patch.approve_cutoff !== undefined) next.review_floor = next.approve_cutoff
        else next.approve_cutoff = next.review_floor
      }
      return next
    })
    setActivePreset(null)
  }

  const applyPreset = (id: string) => {
    const preset = presets.find((item) => item.id === id)
    if (!preset) return
    setPolicy({ ...preset.policy })
    setActivePreset(id)
  }

  /* Experiment planner */
  const [expForm, setExpForm] = useState({
    baselinePct: 52.6,
    mdePct: 5,
    alpha: 0.05,
    power: 0.8,
    dailyTraffic: 1500,
    variants: 2,
  })
  const [exp, setExp] = useState<ExperimentResponse | null>(null)
  const [expLoading, setExpLoading] = useState(false)
  const [expError, setExpError] = useState<string | null>(null)

  const runExperiment = (form = expForm) => {
    setExpLoading(true)
    setExpError(null)
    const payload: ExperimentRequest = {
      baseline_rate: form.baselinePct / 100,
      mde_relative: form.mdePct / 100,
      alpha: form.alpha,
      power: form.power,
      daily_traffic: form.dailyTraffic,
      variants: form.variants,
    }
    api
      .sampleSize(payload)
      .then((data) => setExp(data))
      .catch((err: unknown) => setExpError(err instanceof Error ? err.message : 'Experiment calculation failed'))
      .finally(() => setExpLoading(false))
  }

  useEffect(() => {
    runExperiment()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const m = sim?.metrics
  const frontier = sim?.frontier ?? []

  const fixedCaps = useMemo(
    () => [
      { label: 'Hard LTI cap', value: '60%' },
      { label: 'Hard PTI cap', value: '35%' },
      { label: 'Min credit history', value: '2 years' },
      { label: 'Min employment', value: '1 year' },
      { label: 'LGD', value: '65%' },
      { label: 'Funding cost', value: '3.5%' },
      { label: 'Servicing', value: '1.2% of EAD' },
      { label: 'Avg outstanding', value: '54%' },
    ],
    [],
  )

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Workspace"
        title="Strategy Lab"
        description="Move the policy levers and watch approval, loss and profit respond on the 6,517-account holdout. Then size a controlled test before anything goes live."
        actions={
          <Badge tone="outline">
            <SlidersHorizontal className="h-3 w-3" /> Holdout simulation
          </Badge>
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Levers */}
        <Card className="p-6 xl:col-span-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="eyebrow">Policy levers</div>
              <h2 className="mt-1.5 font-display text-[1.55rem] leading-tight text-ink">Set the risk appetite</h2>
            </div>
            <Badge tone="green">{sim?.policy_version ?? 'POL-2026.1'}</Badge>
          </div>

          <div className="mt-4">
            <div className="mb-2 text-[11px] font-medium text-faint">Presets</div>
            <div className="grid grid-cols-3 gap-2">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={cx(
                    'rounded-xl border px-2 py-2.5 text-center text-[12.5px] font-semibold transition',
                    activePreset === preset.id
                      ? 'border-brand bg-brand text-white shadow-sm'
                      : 'border-line bg-white text-muted hover:border-brand/40 hover:text-ink',
                  )}
                >
                  {preset.name}
                </button>
              ))}
            </div>
            {activePreset && (
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                {presets.find((item) => item.id === activePreset)?.tagline}
              </p>
            )}
          </div>

          <div className="mt-5 space-y-5">
            <SliderRow
              label="Auto-approve cutoff"
              value={policy.approve_cutoff}
              display={`${policy.approve_cutoff}`}
              min={560}
              max={720}
              step={5}
              onChange={(value) => updatePolicy({ approve_cutoff: value })}
              hint="score ≥ cutoff"
            />
            <SliderRow
              label="Review floor"
              value={policy.review_floor}
              display={`${policy.review_floor}`}
              min={520}
              max={700}
              step={5}
              onChange={(value) => updatePolicy({ review_floor: value })}
              hint="below = decline"
            />
            <SliderRow
              label="Max loan-to-income"
              value={policy.max_lti}
              display={fmtPct(policy.max_lti, 0)}
              min={0.3}
              max={0.6}
              step={0.01}
              onChange={(value) => updatePolicy({ max_lti: value })}
              hint="auto-approval overlay"
            />
            <SliderRow
              label="Max payment-to-income"
              value={policy.max_pti}
              display={fmtPct(policy.max_pti, 0)}
              min={0.1}
              max={0.35}
              step={0.01}
              onChange={(value) => updatePolicy({ max_pti: value })}
              hint="auto-approval overlay"
            />
          </div>

          <div className="mt-5 rounded-2xl border border-line bg-canvas/50 px-4 py-3.5">
            <Toggle
              checked={policy.auto_decline_prior_default}
              onChange={(value) => updatePolicy({ auto_decline_prior_default: value })}
              label="Prior default blocks auto-approval"
              hint="When off, a prior default can still be auto-approved if score and affordability pass."
            />
          </div>

          <div className="mt-5">
            <div className="mb-2 text-[11px] font-medium text-faint">Fixed guardrails (not editable)</div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              {fixedCaps.map((item) => (
                <div key={item.label} className="flex items-baseline justify-between gap-2 text-[11.5px]">
                  <span className="text-muted">{item.label}</span>
                  <span className="num font-medium text-ink">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        {/* Results */}
        <div className="space-y-5 xl:col-span-8">
          {simError && <ErrorNote message={simError} onRetry={() => setPolicy((prev) => ({ ...prev }))} />}
          {!sim && simLoading && (
            <Card className="p-6">
              <Loading label="Simulating policy on the holdout portfolio…" />
            </Card>
          )}
          {sim && m && (
            <div className={cx('space-y-5 transition-opacity', simLoading && 'opacity-60')}>
              <Card className="p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="eyebrow">Cutoff frontier</div>
                    <h2 className="mt-1.5 font-display text-[1.55rem] leading-tight text-ink">
                      Profit vs approval trade-off
                    </h2>
                    <p className="mt-1 text-[12.5px] text-muted">
                      Click anywhere on the chart to move the auto-approve cutoff. Overlays and hard caps stay as set.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11.5px] text-muted">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-brand" /> Expected profit
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-0.5 w-4 rounded bg-ink" /> Approval rate
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-0.5 w-4 rounded bg-faint" /> Baseline 640
                    </span>
                  </div>
                </div>

                <div className="mt-4 h-[280px] w-full cursor-crosshair">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={frontier}
                      margin={{ top: 8, right: 0, bottom: 0, left: -10 }}
                      onClick={(state: any) => {
                        const label = Number(state?.activeLabel)
                        if (!Number.isNaN(label) && label >= 560 && label <= 720) {
                          updatePolicy({ approve_cutoff: label })
                        }
                      }}
                    >
                      <defs>
                        <linearGradient id="frontierProfit" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0E7A5F" stopOpacity={0.22} />
                          <stop offset="100%" stopColor="#0E7A5F" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#EEF1EC" vertical={false} />
                      <XAxis
                        dataKey="cutoff"
                        type="number"
                        domain={[560, 730]}
                        ticks={[560, 580, 600, 620, 640, 660, 680, 700, 720]}
                        tick={{ fill: '#8B9992', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="profit"
                        tick={{ fill: '#8B9992', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value: number) => `${value < 0 ? '-' : ''}$${Math.abs(value / 1000).toFixed(0)}K`}
                      />
                      <YAxis
                        yAxisId="rate"
                        orientation="right"
                        domain={[0, 1]}
                        tick={{ fill: '#8B9992', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value: number) => `${Math.round(value * 100)}%`}
                      />
                      <Tooltip
                        content={
                          <ChartTooltip
                            formatter={(value: number, name: string) =>
                              name === 'Approval rate' ? fmtPct(value) : fmtCompactMoney(value)
                            }
                          />
                        }
                        labelFormatter={(label: number) => `Auto-approve cutoff ${label}`}
                      />
                      <ReferenceLine
                        yAxisId="profit"
                        x={640}
                        stroke="#8B9992"
                        strokeDasharray="4 4"
                        label={{ value: 'Baseline', position: 'insideTopLeft', fill: '#8B9992', fontSize: 11 }}
                      />
                      <ReferenceLine
                        yAxisId="profit"
                        x={policy.approve_cutoff}
                        stroke="#0E7A5F"
                        strokeWidth={2}
                        label={{
                          value: `Current ${policy.approve_cutoff}`,
                          position: 'insideTopRight',
                          fill: '#0E7A5F',
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      />
                      <Area
                        yAxisId="profit"
                        type="monotone"
                        dataKey="expected_profit"
                        name="Expected profit"
                        stroke="#0E7A5F"
                        strokeWidth={2.5}
                        fill="url(#frontierProfit)"
                        activeDot={{ r: 4, fill: '#0E7A5F', stroke: '#fff', strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                      <Line
                        yAxisId="rate"
                        type="monotone"
                        dataKey="approval_rate"
                        name="Approval rate"
                        stroke="#12211C"
                        strokeWidth={1.75}
                        strokeDasharray="5 4"
                        dot={false}
                        activeDot={{ r: 3.5, fill: '#12211C' }}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-line pt-3 text-[12px] text-muted">
                  <span>
                    <span className="text-faint">Approved</span>{' '}
                    <strong className="num font-semibold text-ink">{fmtNum(m.approved_accounts)}</strong> accounts
                  </span>
                  <span>
                    <span className="text-faint">Referred</span>{' '}
                    <strong className="num font-semibold text-ink">{fmtNum(m.review_accounts)}</strong>
                  </span>
                  <span>
                    <span className="text-faint">Declined</span>{' '}
                    <strong className="num font-semibold text-ink">{fmtNum(m.declined_accounts)}</strong>
                  </span>
                  <span>
                    <span className="text-faint">Avg loan</span>{' '}
                    <strong className="num font-semibold text-ink">{fmtMoney(m.average_loan_size)}</strong>
                  </span>
                  <span>
                    <span className="text-faint">Profit / approved</span>{' '}
                    <strong className="num font-semibold text-ink">{fmtMoney(m.expected_profit_per_approved)}</strong>
                  </span>
                </div>
              </Card>

              <Card className="overflow-hidden">
                <div className="px-6 pb-3 pt-6">
                  <div className="eyebrow">Pricing grid</div>
                  <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">By risk grade</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px] border-collapse">
                    <thead>
                      <tr className="border-y border-line bg-canvas/60">
                        <th className="table-head px-6 py-2.5">Grade</th>
                        <th className="table-head px-3 py-2.5 text-right">APR</th>
                        <th className="table-head px-3 py-2.5 text-right">Accounts</th>
                        <th className="table-head px-3 py-2.5 text-right">Approval</th>
                        <th className="table-head px-3 py-2.5 text-right">Actual default</th>
                        <th className="table-head px-6 py-2.5 text-right">Profit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sim.by_grade.map((row) => (
                        <tr key={row.grade} className="border-b border-line/70 last:border-0">
                          <td className="px-6 py-2.5">
                            <span className="flex items-center gap-2">
                              <span
                                className="flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-bold text-white"
                                style={{ background: GRADE_COLORS[row.grade] }}
                              >
                                {row.grade}
                              </span>
                              <span className="text-[12.5px] text-muted">{row.label}</span>
                            </span>
                          </td>
                          <td className="num px-3 py-2.5 text-right text-[13px] text-ink">{fmtPct(row.apr)}</td>
                          <td className="num px-3 py-2.5 text-right text-[13px] text-ink">{fmtNum(row.accounts)}</td>
                          <td className="num px-3 py-2.5 text-right text-[13px] text-ink">{fmtPct(row.approval_rate)}</td>
                          <td className="num px-3 py-2.5 text-right text-[13px] text-ink">
                            {row.approved_accounts > 0 ? fmtPct(row.actual_default_rate) : '—'}
                          </td>
                          <td className="num px-6 py-2.5 text-right text-[13px] font-medium text-ink">
                            {row.approved_accounts > 0 ? fmtCompactMoney(row.expected_profit) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>

      {/* Experiment planner */}
      <Card className="mt-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="eyebrow">Experiment design</div>
            <h2 className="mt-1.5 font-display text-[1.65rem] leading-tight text-ink">Size a challenger test</h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">
              Before a policy change goes live, size the test. This uses a two-sided two-proportion z-test and applies
              a Bonferroni correction when more than one challenger is compared with control.
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-lime-soft text-[#3F6B12]">
            <FlaskConical className="h-[18px] w-[18px]" />
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-ink">Baseline rate</span>
                <div className="relative">
                  <input
                    type="number"
                    className="input num pr-8"
                    step={0.1}
                    min={0.1}
                    max={99.9}
                    value={expForm.baselinePct}
                    onChange={(e) => setExpForm((prev) => ({ ...prev, baselinePct: Number(e.target.value) }))}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-faint">%</span>
                </div>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-ink">Relative MDE</span>
                <div className="relative">
                  <input
                    type="number"
                    className="input num pr-8"
                    step={0.5}
                    min={0.5}
                    max={100}
                    value={expForm.mdePct}
                    onChange={(e) => setExpForm((prev) => ({ ...prev, mdePct: Number(e.target.value) }))}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-faint">%</span>
                </div>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-ink">Alpha (two-sided)</span>
                <select
                  className="select num"
                  value={expForm.alpha}
                  onChange={(e) => setExpForm((prev) => ({ ...prev, alpha: Number(e.target.value) }))}
                >
                  <option value={0.1}>0.10</option>
                  <option value={0.05}>0.05</option>
                  <option value={0.01}>0.01</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-ink">Power (1 − β)</span>
                <select
                  className="select num"
                  value={expForm.power}
                  onChange={(e) => setExpForm((prev) => ({ ...prev, power: Number(e.target.value) }))}
                >
                  <option value={0.8}>0.80</option>
                  <option value={0.85}>0.85</option>
                  <option value={0.9}>0.90</option>
                  <option value={0.95}>0.95</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-ink">Eligible apps / day</span>
                <input
                  type="number"
                  className="input num"
                  min={1}
                  step={100}
                  value={expForm.dailyTraffic}
                  onChange={(e) => setExpForm((prev) => ({ ...prev, dailyTraffic: Number(e.target.value) }))}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-ink">Arms (incl. control)</span>
                <select
                  className="select num"
                  value={expForm.variants}
                  onChange={(e) => setExpForm((prev) => ({ ...prev, variants: Number(e.target.value) }))}
                >
                  <option value={2}>2 arms</option>
                  <option value={3}>3 arms</option>
                  <option value={4}>4 arms</option>
                </select>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn-primary flex-1" onClick={() => runExperiment()} disabled={expLoading}>
                {expLoading ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    Calculating…
                  </>
                ) : (
                  <>
                    <Beaker className="h-4 w-4" /> Plan experiment
                  </>
                )}
              </button>
              {m && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    const next = { ...expForm, baselinePct: Number((m.approval_rate * 100).toFixed(1)) }
                    setExpForm(next)
                    runExperiment(next)
                  }}
                >
                  Use current approval rate
                </button>
              )}
            </div>
            {expError && (
              <div className="mt-3">
                <ErrorNote message={expError} />
              </div>
            )}
            <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-faint">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Sample size is per arm. For credit outcomes, wait for the performance window to season before judging a
              default-rate difference.
            </p>
          </div>

          <div className="lg:col-span-8">
            {exp ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl bg-forest-900 p-4 text-white">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-white/45">
                      <Users className="h-3.5 w-3.5" /> Per arm
                    </div>
                    <div className="num mt-2 text-[1.9rem] font-semibold leading-none text-lime">{fmtNum(exp.sample_per_arm)}</div>
                    <div className="mt-1.5 text-[11.5px] text-white/50">applications needed</div>
                  </div>
                  <div className="rounded-2xl bg-canvas p-4">
                    <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Total sample</div>
                    <div className="num mt-2 text-[1.9rem] font-semibold leading-none text-ink">{fmtNum(exp.total_sample)}</div>
                    <div className="mt-1.5 text-[11.5px] text-muted">
                      {exp.inputs.variants} arms · {fmtNum(exp.daily_traffic_per_arm)} / arm / day
                    </div>
                  </div>
                  <div className="rounded-2xl bg-canvas p-4">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">
                      <CalendarClock className="h-3.5 w-3.5" /> Duration
                    </div>
                    <div className="num mt-2 text-[1.9rem] font-semibold leading-none text-ink">{fmtNum(exp.duration_days)} days</div>
                    <div className="mt-1.5 text-[11.5px] text-muted">≈ {exp.duration_weeks} weeks at current traffic</div>
                  </div>
                </div>

                <div className="rounded-2xl border border-line bg-canvas/50 px-4 py-3.5 text-[13px] leading-relaxed text-ink">
                  {exp.interpretation}
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="overflow-hidden rounded-2xl border border-line">
                    <div className="border-b border-line bg-canvas/60 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">
                      Sensitivity to MDE
                    </div>
                    <div className="max-h-[230px] overflow-y-auto">
                      <table className="w-full border-collapse">
                        <thead className="sticky top-0 bg-white">
                          <tr className="border-b border-line">
                            <th className="table-head px-4 py-2">MDE</th>
                            <th className="table-head px-3 py-2 text-right">Per arm</th>
                            <th className="table-head px-3 py-2 text-right">Total</th>
                            <th className="table-head px-4 py-2 text-right">Days</th>
                          </tr>
                        </thead>
                        <tbody>
                          {exp.mde_curve.map((row) => {
                            const active = Math.abs(row.relative_mde_pct - expForm.mdePct) < 0.01
                            return (
                              <tr
                                key={row.relative_mde_pct}
                                className={cx('border-b border-line/60 last:border-0', active && 'bg-lime-soft/60')}
                              >
                                <td className="num px-4 py-2 text-[12.5px] font-medium text-ink">{row.relative_mde_pct}%</td>
                                <td className="num px-3 py-2 text-right text-[12.5px] text-ink">{fmtNum(row.sample_per_arm)}</td>
                                <td className="num px-3 py-2 text-right text-[12.5px] text-muted">{fmtNum(row.total_sample)}</td>
                                <td className="num px-4 py-2 text-right text-[12.5px] text-muted">{fmtNum(row.duration_days)}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-line p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">Test hygiene</div>
                    <ul className="mt-2.5 space-y-2">
                      {exp.guidance.map((item, index) => (
                        <li key={index} className="flex items-start gap-2 text-[12px] leading-relaxed text-muted">
                          <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-brand" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-line p-10 text-sm text-muted">
                {expLoading ? 'Calculating sample size…' : 'Set the test parameters and plan the experiment.'}
              </div>
            )}
          </div>
        </div>
      </Card>

      <p className="mt-5 text-[11.5px] leading-relaxed text-faint">
        Simulation runs on the {sim ? fmtNum(sim.portfolio.n) : '6,517'}-account holdout from the Kaggle Credit Risk
        Dataset (simulated applications). Expected profit = APR × 54% × EAD − 3.5% × 54% × EAD − 1.2% × EAD − PD × 65% ×
        EAD, undiscounted and before operating overhead. Actual default rate is the realised holdout outcome.
      </p>
    </div>
  )
}
