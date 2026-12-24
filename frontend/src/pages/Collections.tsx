import { useEffect, useState } from 'react'
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  HeartHandshake,
  Info,
  Phone,
  Target,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import { api, type QueueRow } from '../lib/api'
import { useApi } from '../lib/useApi'
import { cx, fmtCompactMoney, fmtMoney, fmtNum, fmtPct } from '../lib/format'
import { Badge, Card, ChartTooltip, ErrorNote, Loading, PageHeader } from '../components/ui'

const SEGMENT_COLORS: Record<string, string> = {
  early_intervention: '#0E7A5F',
  collections: '#D9A441',
  recovery: '#C2453A',
  retention: '#4FA98F',
}

const PRIORITY_TONES: Record<string, string> = {
  P1: 'bg-[#FBEAE8] text-[#8F2E26]',
  P2: 'bg-[#FBF3E2] text-[#8A5D0F]',
  P3: 'bg-brand-light text-brand-dark',
  P4: 'bg-canvas text-muted',
}

const PAGE_SIZE = 25

function Kpi({
  label,
  value,
  sub,
  icon,
  accent = 'brand',
}: {
  label: string
  value: string
  sub: string
  icon: React.ReactNode
  accent?: 'brand' | 'lime' | 'amber' | 'red'
}) {
  const accents: Record<string, string> = {
    brand: 'bg-brand-light text-brand-dark',
    lime: 'bg-lime-soft text-[#3F6B12]',
    amber: 'bg-[#FBF3E2] text-[#8A5D0F]',
    red: 'bg-[#FBEAE8] text-[#8F2E26]',
  }
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="eyebrow">{label}</div>
        <span className={cx('flex h-9 w-9 items-center justify-center rounded-xl', accents[accent])}>{icon}</span>
      </div>
      <div className="num mt-3 text-[1.85rem] font-semibold leading-none tracking-[-0.02em] text-ink">{value}</div>
      <div className="mt-2.5 text-[12px] leading-relaxed text-muted">{sub}</div>
    </div>
  )
}

export default function Collections() {
  const [segment, setSegment] = useState<string | null>(null)
  const [priority, setPriority] = useState<string | null>(null)
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState<QueueRow | null>(null)

  const { data, error, loading, reload } = useApi(
    () => api.collections({ segment, priority_band: priority, limit: PAGE_SIZE, offset }),
    [segment, priority, offset],
  )

  useEffect(() => {
    if (!data) return
    if (!selected || !data.queue.some((row) => row.id === selected.id)) {
      setSelected(data.queue[0] ?? null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const changeSegment = (next: string | null) => {
    setSegment(next)
    setOffset(0)
  }
  const changePriority = (next: string | null) => {
    setPriority(next)
    setOffset(0)
  }

  if (loading && !data) {
    return (
      <>
        <PageHeader eyebrow="Workspace" title="Collections & Retention" description="Building the prioritised contact queue…" />
        <Loading label="Scoring accounts and building the queue…" />
      </>
    )
  }
  if (error || !data) {
    return (
      <>
        <PageHeader eyebrow="Workspace" title="Collections & Retention" />
        <ErrorNote message={error ?? 'Collections data unavailable'} onRetry={reload} />
      </>
    )
  }

  const s = data.summary
  const meta = data.meta
  const qm = data.queue_meta
  const pageStart = qm.filtered_total === 0 ? 0 : qm.offset + 1
  const pageEnd = Math.min(qm.offset + qm.limit, qm.filtered_total)
  const hasPrev = qm.offset > 0
  const hasNext = qm.offset + qm.limit < qm.filtered_total

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Workspace"
        title="Collections & Retention"
        description="A behavioural score turns next-month default risk into a prioritised contact queue: who to call, how, and what the treatment is worth."
        actions={
          <Badge tone="green">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" /> {meta.model.name} v{meta.model.version}
          </Badge>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Accounts in queue"
          value={fmtNum(s.accounts)}
          sub={`Positive-balance holdout accounts · avg balance ${fmtMoney(s.average_balance)}`}
          icon={<Users className="h-[18px] w-[18px]" />}
          accent="brand"
        />
        <Kpi
          label="Balance at risk"
          value={fmtCompactMoney(s.total_balance)}
          sub={`Weighted PD ${fmtPct(s.weighted_pd)} · observed default ${fmtPct(s.observed_default_rate)}`}
          icon={<Wallet className="h-[18px] w-[18px]" />}
          accent="amber"
        />
        <Kpi
          label="High priority · P1–P2"
          value={fmtNum(s.high_priority_accounts)}
          sub={`${fmtPct(s.high_priority_share)} of balance · ${fmtCompactMoney(s.high_priority_balance)}`}
          icon={<Target className="h-[18px] w-[18px]" />}
          accent="red"
        />
        <Kpi
          label="Net value of treatment"
          value={fmtCompactMoney(s.net_value)}
          sub={`Incremental recovery ${fmtCompactMoney(s.incremental_recovery)} · cost ${fmtCompactMoney(s.treatment_cost)} · ${s.roi_on_cost.toFixed(1)}× ROI`}
          icon={<TrendingUp className="h-[18px] w-[18px]" />}
          accent="lime"
        />
      </div>

      {/* Segments */}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="eyebrow">Segments</div>
          <h2 className="mt-1 font-display text-[1.55rem] leading-tight text-ink">Where the balance sits</h2>
        </div>
        <span className="text-[12px] text-muted">
          {segment ? 'Filtering the queue by segment — click again to clear.' : 'Click a segment to filter the queue.'}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.segments.map((seg) => {
          const active = segment === seg.id
          return (
            <button
              key={seg.id}
              type="button"
              onClick={() => changeSegment(active ? null : seg.id)}
              className={cx(
                'card p-5 text-left transition hover:-translate-y-0.5 hover:shadow-lift',
                active && 'border-brand ring-2 ring-brand/20',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: SEGMENT_COLORS[seg.id] }} />
                  {seg.label}
                </span>
                <span className="num rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-muted">
                  {fmtNum(seg.accounts)}
                </span>
              </div>
              <p className="mt-1.5 min-h-[36px] text-[11.5px] leading-relaxed text-muted">{seg.description}</p>
              <div className="num mt-3 text-[1.5rem] font-semibold leading-none tracking-tight text-ink">
                {fmtCompactMoney(seg.balance)}
              </div>
              <div className="mt-1 text-[11px] text-faint">{fmtPct(seg.balance_share)} of queue balance</div>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-[11px]">
                <div>
                  <div className="text-faint">Avg PD</div>
                  <div className="num mt-0.5 font-semibold text-ink">{fmtPct(seg.avg_pd)}</div>
                </div>
                <div>
                  <div className="text-faint">Observed</div>
                  <div className="num mt-0.5 font-semibold text-ink">{fmtPct(seg.observed_default_rate)}</div>
                </div>
                <div>
                  <div className="text-faint">Net value</div>
                  <div className="num mt-0.5 font-semibold text-ink">{fmtCompactMoney(seg.net_value)}</div>
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Mix charts */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="eyebrow">Delinquency</div>
              <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Where accounts sit today</h3>
            </div>
            <div className="flex items-center gap-4 text-[11.5px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-brand" /> Accounts
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded bg-ink" /> Observed default
              </span>
            </div>
          </div>
          <div className="mt-4 h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.delinquency_mix} margin={{ top: 8, right: 0, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="#EEF1EC" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#5F6F68', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="accounts" tick={{ fill: '#8B9992', fontSize: 11 }} axisLine={false} tickLine={false} />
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
                  cursor={{ fill: 'rgba(13,31,26,0.04)' }}
                  content={
                    <ChartTooltip
                      formatter={(value: number, name: string) =>
                        name === 'Observed default' ? fmtPct(value) : fmtNum(value)
                      }
                    />
                  }
                />
                <Bar yAxisId="accounts" dataKey="accounts" name="Accounts" radius={[7, 7, 0, 0]} barSize={56} isAnimationActive={false}>
                  {data.delinquency_mix.map((row) => (
                    <Cell
                      key={row.label}
                      fill={row.label === '3+ months' ? '#C2453A' : row.label === '1–2 months' ? '#D9A441' : '#0E7A5F'}
                    />
                  ))}
                </Bar>
                <Line
                  yAxisId="rate"
                  type="monotone"
                  dataKey="observed_default_rate"
                  name="Observed default"
                  stroke="#12211C"
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: '#fff', stroke: '#12211C', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="eyebrow">Prioritisation</div>
              <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Priority bands</h3>
              <p className="mt-1 text-[12px] text-muted">
                100 × (0.40 × balance percentile + 0.35 × PD percentile + 0.25 × delinquency severity)
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-3.5">
            {data.priority_bands.map((band) => (
              <div key={band.id}>
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="flex items-center gap-2 font-medium text-ink">
                    <span className={cx('rounded-full px-2 py-0.5 text-[10.5px] font-bold', PRIORITY_TONES[band.id])}>
                      {band.id}
                    </span>
                    {band.label.split('·')[1]?.trim() ?? band.label}
                  </span>
                  <span className="num text-xs text-muted">
                    {fmtNum(band.accounts)} accounts · {fmtPct(band.share)} · {fmtCompactMoney(band.balance)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-canvas">
                  <div
                    className="h-2 rounded-full"
                    style={{
                      width: `${Math.max(2, band.share * 100)}%`,
                      background:
                        band.id === 'P1' ? '#C2453A' : band.id === 'P2' ? '#D9A441' : band.id === 'P3' ? '#0E7A5F' : '#B9C4BE',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between rounded-2xl bg-canvas px-4 py-3 text-[12px]">
            <span className="text-muted">Net value concentrated in P1–P2</span>
            <span className="num font-semibold text-ink">
              {fmtCompactMoney(
                data.priority_bands.filter((band) => band.id === 'P1' || band.id === 'P2').reduce((sum, band) => sum + band.net_value, 0),
              )}
            </span>
          </div>
        </Card>
      </div>

      {/* Queue + detail */}
      <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="overflow-hidden xl:col-span-8">
          <div className="flex flex-col gap-3 px-6 pb-4 pt-6 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="eyebrow">Contact queue</div>
              <h2 className="mt-1.5 font-display text-[1.55rem] leading-tight text-ink">Who to contact next</h2>
              <p className="mt-1 text-[12.5px] text-muted">
                Ranked by priority. Select an account to see its treatment and expected value.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                className="select !w-auto !py-2 text-[12.5px]"
                value={segment ?? ''}
                onChange={(e) => changeSegment(e.target.value || null)}
              >
                <option value="">All segments</option>
                {data.segments.map((seg) => (
                  <option key={seg.id} value={seg.id}>
                    {seg.label}
                  </option>
                ))}
              </select>
              <select
                className="select !w-auto !py-2 text-[12.5px]"
                value={priority ?? ''}
                onChange={(e) => changePriority(e.target.value || null)}
              >
                <option value="">All priorities</option>
                {data.priority_bands.map((band) => (
                  <option key={band.id} value={band.id}>
                    {band.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={cx('overflow-x-auto transition-opacity', loading && 'opacity-60')}>
            <table className="w-full min-w-[760px] border-collapse">
              <thead>
                <tr className="border-y border-line bg-canvas/60">
                  <th className="table-head px-4 py-2.5">#</th>
                  <th className="table-head px-3 py-2.5">Account</th>
                  <th className="table-head px-3 py-2.5 text-right">Balance</th>
                  <th className="table-head px-3 py-2.5 text-right">DPD</th>
                  <th className="table-head px-3 py-2.5 text-right">Score</th>
                  <th className="table-head px-3 py-2.5 text-right">PD</th>
                  <th className="table-head px-3 py-2.5">Segment</th>
                  <th className="table-head px-3 py-2.5">Priority</th>
                  <th className="table-head px-4 py-2.5 text-right">Net value</th>
                </tr>
              </thead>
              <tbody>
                {data.queue.map((row) => {
                  const active = selected?.id === row.id
                  return (
                    <tr
                      key={row.id}
                      onClick={() => setSelected(row)}
                      className={cx(
                        'cursor-pointer border-b border-line/70 transition last:border-0',
                        active ? 'bg-brand-light/60' : 'hover:bg-canvas/60',
                      )}
                    >
                      <td className="num px-4 py-2.5 text-[12px] text-faint">{row.rank}</td>
                      <td className="num px-3 py-2.5 text-[12.5px] font-medium text-ink">{row.id}</td>
                      <td className="num px-3 py-2.5 text-right text-[13px] text-ink">{fmtMoney(row.balance)}</td>
                      <td className="num px-3 py-2.5 text-right text-[13px] text-ink">
                        {row.pay_0 > 0 ? `${row.pay_0} mo` : 'Current'}
                      </td>
                      <td className="num px-3 py-2.5 text-right text-[13px] font-semibold text-ink">{row.score}</td>
                      <td className="num px-3 py-2.5 text-right text-[13px] text-ink">{row.pd_percent.toFixed(1)}%</td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ background: SEGMENT_COLORS[row.segment] }}
                          />
                          {row.segment_label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={cx('rounded-full px-2 py-0.5 text-[10.5px] font-bold', PRIORITY_TONES[row.priority_band])}>
                          {row.priority_band}
                        </span>
                      </td>
                      <td className="num px-4 py-2.5 text-right text-[13px] font-medium text-ink">
                        {fmtMoney(row.net_value)}
                      </td>
                    </tr>
                  )
                })}
                {data.queue.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-6 py-12 text-center text-sm text-muted">
                      No accounts match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-3.5">
            <span className="num text-[12px] text-muted">
              Showing {fmtNum(pageStart)}–{fmtNum(pageEnd)} of {fmtNum(qm.filtered_total)}
              {qm.filtered_total !== qm.total ? ` (filtered from ${fmtNum(qm.total)})` : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn-ghost !px-3 !py-1.5 text-xs"
                disabled={!hasPrev}
                onClick={() => setOffset(Math.max(0, qm.offset - qm.limit))}
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </button>
              <button
                type="button"
                className="btn-ghost !px-3 !py-1.5 text-xs"
                disabled={!hasNext}
                onClick={() => setOffset(qm.offset + qm.limit)}
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </Card>

        {/* Account detail */}
        <div className="xl:col-span-4">
          <Card className="sticky top-24 p-6">
            {selected ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="eyebrow">Account detail</div>
                    <h3 className="num mt-1.5 text-[1.35rem] font-semibold leading-none text-ink">{selected.id}</h3>
                  </div>
                  <span className={cx('rounded-full px-2.5 py-1 text-[11px] font-bold', PRIORITY_TONES[selected.priority_band])}>
                    {selected.priority_label}
                  </span>
                </div>

                <div className="mt-4 flex items-end justify-between gap-3 rounded-2xl bg-forest-900 px-4 py-4 text-white">
                  <div>
                    <div className="text-[11px] text-white/45">Outstanding balance</div>
                    <div className="num mt-1 text-[1.8rem] font-semibold leading-none text-lime">
                      {fmtMoney(selected.balance)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-white/45">Behavioural PD</div>
                    <div className="num mt-1 text-[1.3rem] font-semibold leading-none text-white">
                      {selected.pd_percent.toFixed(1)}%
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-canvas px-2 py-2.5">
                    <div className="text-[10.5px] text-faint">Score</div>
                    <div className="num mt-0.5 text-[15px] font-semibold text-ink">{selected.score}</div>
                  </div>
                  <div className="rounded-xl bg-canvas px-2 py-2.5">
                    <div className="text-[10.5px] text-faint">Utilisation</div>
                    <div className="num mt-0.5 text-[15px] font-semibold text-ink">{fmtPct(selected.utilization, 0)}</div>
                  </div>
                  <div className="rounded-xl bg-canvas px-2 py-2.5">
                    <div className="text-[10.5px] text-faint">Delinquency</div>
                    <div className="num mt-0.5 text-[15px] font-semibold text-ink">
                      {selected.pay_0 > 0 ? `${selected.pay_0} mo` : 'Current'}
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded-2xl border border-line p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                      <Phone className="h-3.5 w-3.5 text-brand" /> {selected.treatment_name}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                    <span className="rounded-full bg-canvas px-2 py-0.5">{selected.channel}</span>
                    <span className="rounded-full bg-canvas px-2 py-0.5">{selected.segment_label}</span>
                    <span className="num">Cost {fmtMoney(selected.cost, { cents: true })}</span>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                    {data.treatments.find((item) => item.id === selected.treatment)?.description}
                  </p>
                </div>

                <dl className="mt-4 space-y-2 text-[12.5px]">
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Expected recovery · no contact</dt>
                    <dd className="num font-medium text-ink">{fmtMoney(selected.expected_recovery_baseline)}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Expected recovery · with treatment</dt>
                    <dd className="num font-medium text-ink">{fmtMoney(selected.expected_recovery_treatment)}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Incremental recovery</dt>
                    <dd className="num font-medium text-brand-dark">+{fmtMoney(selected.incremental_value)}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Treatment cost</dt>
                    <dd className="num font-medium text-muted">−{fmtMoney(selected.cost, { cents: true })}</dd>
                  </div>
                  <div className="flex items-center justify-between border-t border-line pt-2">
                    <dt className="font-semibold text-ink">Net value</dt>
                    <dd className="num font-bold text-ink">{fmtMoney(selected.net_value)}</dd>
                  </div>
                </dl>

                <div className="mt-4 flex items-center justify-between rounded-xl bg-canvas px-3.5 py-2.5 text-[11.5px]">
                  <span className="text-muted">Observed holdout outcome</span>
                  <span
                    className={cx(
                      'rounded-full px-2 py-0.5 text-[10.5px] font-bold',
                      selected.actual_default ? 'bg-[#FBEAE8] text-[#8F2E26]' : 'bg-brand-light text-brand-dark',
                    )}
                  >
                    {selected.actual_default ? 'Defaulted next month' : 'Did not default'}
                  </span>
                </div>
              </>
            ) : (
              <div className="py-10 text-center text-sm text-muted">Select an account from the queue.</div>
            )}
          </Card>
        </div>
      </div>

      {/* Assumptions */}
      <Card className="mt-5 p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime-soft text-[#3F6B12]">
            <Info className="h-[18px] w-[18px]" />
          </span>
          <div>
            <div className="eyebrow">Assumptions & transparency</div>
            <h3 className="mt-1 font-display text-[1.35rem] leading-tight text-ink">What the numbers mean</h3>
            <p className="mt-1.5 max-w-4xl text-[12.5px] leading-relaxed text-muted">{meta.note}</p>
            <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-1.5 text-[12px] text-muted sm:grid-cols-2">
              <div>
                <span className="font-medium text-ink">Model.</span> {meta.model.name} v{meta.model.version} · AUC{' '}
                {meta.model.auc.toFixed(3)} · Gini {meta.model.gini.toFixed(3)} · Brier {meta.model.brier.toFixed(3)} · next-month
                default horizon.
              </div>
              <div>
                <span className="font-medium text-ink">Base recovery.</span> {meta.assumptions.base_recovery_formula} with LGD{' '}
                {fmtPct(meta.assumptions.card_lgd, 0)}.
              </div>
              <div>
                <span className="font-medium text-ink">Currency.</span> {meta.assumptions.currency_note}
              </div>
              <div>
                <span className="font-medium text-ink">Fairness screen.</span> {meta.fairness.attribute_label} · minimum AIR{' '}
                {meta.fairness.min_air.toFixed(2)} ({meta.fairness.min_air_group}) ·{' '}
                {meta.fairness.four_fifths_pass ? 'passes' : 'below'} the 0.80 four-fifths floor.
              </div>
            </div>
          </div>
        </div>
      </Card>

      <div className="mt-4 flex items-center gap-2 text-[11.5px] text-faint">
        <HeartHandshake className="h-3.5 w-3.5" />
        Treatment recommendations are decision support for collections agents, not automated enforcement.
      </div>
    </div>
  )
}
