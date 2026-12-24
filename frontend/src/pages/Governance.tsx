import { useState } from 'react'
import {
  AlertTriangle,
  BookLock,
  CheckCircle2,
  Database,
  FileCheck2,
  Scale,
  ShieldCheck,
} from 'lucide-react'
import { api } from '../lib/api'
import { useApi } from '../lib/useApi'
import { cx, fmtNum, fmtPct } from '../lib/format'
import { Badge, Card, ErrorNote, KeyValue, Loading, PageHeader } from '../components/ui'

type TabId = 'card' | 'fairness' | 'data' | 'policy'

const TABS: Array<{ id: TabId; label: string; icon: typeof ShieldCheck }> = [
  { id: 'card', label: 'Model card', icon: FileCheck2 },
  { id: 'fairness', label: 'Fairness & ethics', icon: Scale },
  { id: 'data', label: 'Data quality', icon: Database },
  { id: 'policy', label: 'Reason codes & policy', icon: BookLock },
]

function ListBlock({ title, items, tone = 'neutral' }: { title: string; items: string[]; tone?: 'neutral' | 'amber' }) {
  return (
    <div>
      <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">{title}</div>
      <ul className="mt-2.5 space-y-2">
        {items.map((item, index) => (
          <li key={index} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-muted">
            <span
              className={cx(
                'mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full',
                tone === 'amber' ? 'bg-warn' : 'bg-brand',
              )}
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function GroupTable({
  groups,
  kind,
}: {
  groups: Array<{
    group: string
    applications?: number
    approval_rate?: number
    accounts?: number
    flag_rate?: number
    avg_pd: number
    observed_default_rate: number
    air: number
  }>
  kind: 'underwriting' | 'behavioural'
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse">
        <thead>
          <tr className="border-y border-line bg-canvas/60">
            <th className="table-head px-4 py-2.5">Group</th>
            <th className="table-head px-3 py-2.5 text-right">{kind === 'underwriting' ? 'Applications' : 'Accounts'}</th>
            <th className="table-head px-3 py-2.5 text-right">{kind === 'underwriting' ? 'Approval rate' : 'Flag rate'}</th>
            <th className="table-head px-3 py-2.5 text-right">Avg PD</th>
            <th className="table-head px-3 py-2.5 text-right">Observed default</th>
            <th className="table-head px-4 py-2.5 text-right">AIR</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => {
            const rate = kind === 'underwriting' ? group.approval_rate ?? 0 : group.flag_rate ?? 0
            const count = kind === 'underwriting' ? group.applications ?? 0 : group.accounts ?? 0
            return (
              <tr key={group.group} className="border-b border-line/70 last:border-0">
                <td className="px-4 py-3 text-[13px] font-medium text-ink">{group.group}</td>
                <td className="num px-3 py-3 text-right text-[13px] text-ink">{fmtNum(count)}</td>
                <td className="num px-3 py-3 text-right text-[13px] text-ink">{fmtPct(rate)}</td>
                <td className="num px-3 py-3 text-right text-[13px] text-muted">{fmtPct(group.avg_pd)}</td>
                <td className="num px-3 py-3 text-right text-[13px] text-muted">{fmtPct(group.observed_default_rate)}</td>
                <td className="px-4 py-3 text-right">
                  <span
                    className={cx(
                      'num inline-flex rounded-full px-2 py-0.5 text-[12px] font-bold',
                      group.air >= 0.8 ? 'bg-brand-light text-brand-dark' : 'bg-[#FBEAE8] text-[#8F2E26]',
                    )}
                  >
                    {group.air.toFixed(2)}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function Governance() {
  const { data, error, loading, reload } = useApi(api.governance, [])
  const [tab, setTab] = useState<TabId>('card')

  if (loading && !data) {
    return (
      <>
        <PageHeader eyebrow="Assurance" title="Governance" description="Loading the model card and assurance pack…" />
        <Loading label="Loading governance pack…" />
      </>
    )
  }
  if (error || !data) {
    return (
      <>
        <PageHeader eyebrow="Assurance" title="Governance" />
        <ErrorNote message={error ?? 'Governance data unavailable'} onRetry={reload} />
      </>
    )
  }

  const mc = data.model_card
  const bw = mc.behavioural_model
  const perf = mc.performance
  const cm = perf.confusion_matrix ?? {}

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Assurance"
        title="Governance & model risk"
        description="The documentation pack an interviewer, validator or model risk committee would expect: purpose, boundaries, excluded attributes, controls, fairness evidence and data quality."
        actions={
          <a href="/api/model-card" target="_blank" rel="noreferrer" className="btn-ghost">
            <FileCheck2 className="h-4 w-4" /> Open raw model card JSON
          </a>
        }
      />

      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cx(
                'inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold transition',
                active
                  ? 'bg-forest-900 text-white shadow-sm'
                  : 'border border-line bg-white text-muted hover:border-brand/40 hover:text-ink',
              )}
            >
              <Icon className={cx('h-4 w-4', active ? 'text-lime' : 'text-faint')} />
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'card' && (
        <div className="mt-5 space-y-5">
          <Card className="p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div>
                <div className="eyebrow">Underwriting champion</div>
                <h2 className="mt-1.5 font-display text-[2rem] leading-tight text-ink">{mc.name}</h2>
                <p className="mt-1.5 max-w-3xl text-[13.5px] leading-relaxed text-muted">
                  {mc.model_type} · target <span className="font-medium text-ink">{mc.target}</span> · horizon{' '}
                  <span className="font-medium text-ink">{mc.horizon}</span>
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Badge tone="green">v{mc.version}</Badge>
                <Badge tone="outline">{mc.status}</Badge>
                <Badge tone="outline">Owner · {mc.owner}</Badge>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
              {[
                ['AUC', perf.auc?.toFixed(4)],
                ['Gini', perf.gini?.toFixed(4)],
                ['KS', perf.ks?.toFixed(4)],
                ['Brier', perf.brier?.toFixed(4)],
                ['Log loss', perf.log_loss?.toFixed(4)],
                ['Accuracy', fmtPct(perf.accuracy ?? 0)],
                ['Precision', fmtPct(perf.precision ?? 0)],
                ['Recall', fmtPct(perf.recall ?? 0)],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-2xl bg-canvas px-4 py-3">
                  <div className="text-[11px] text-faint">{label}</div>
                  <div className="num mt-1 text-[1.2rem] font-semibold leading-none text-ink">{value ?? '—'}</div>
                </div>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-2xl border border-line p-4">
                <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">Holdout confusion matrix</div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-xl bg-brand-light px-3 py-2.5">
                    <div className="num text-lg font-semibold text-brand-dark">{fmtNum(cm.tp ?? 0)}</div>
                    <div className="text-[10.5px] text-muted">True defaults caught</div>
                  </div>
                  <div className="rounded-xl bg-[#FBEAE8] px-3 py-2.5">
                    <div className="num text-lg font-semibold text-[#8F2E26]">{fmtNum(cm.fp ?? 0)}</div>
                    <div className="text-[10.5px] text-muted">False positives</div>
                  </div>
                  <div className="rounded-xl bg-[#FBF3E2] px-3 py-2.5">
                    <div className="num text-lg font-semibold text-[#8A5D0F]">{fmtNum(cm.fn ?? 0)}</div>
                    <div className="text-[10.5px] text-muted">Defaults missed</div>
                  </div>
                  <div className="rounded-xl bg-canvas px-3 py-2.5">
                    <div className="num text-lg font-semibold text-ink">{fmtNum(cm.tn ?? 0)}</div>
                    <div className="text-[10.5px] text-muted">True repaid</div>
                  </div>
                </div>
                <p className="mt-3 text-[11.5px] leading-relaxed text-faint">
                  Threshold {fmtPct(perf.threshold ?? 0)} chosen for balance between recall and precision; the policy
                  then applies score and affordability overlays.
                </p>
              </div>

              <div className="rounded-2xl border border-line p-4 lg:col-span-2">
                <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">Training data & split</div>
                <dl className="mt-2 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                  <div>
                    <KeyValue label="Source" value={<span className="text-[12.5px]">{mc.training_data.name}</span>} />
                    <KeyValue label="Rows" value={fmtNum(mc.training_data.rows)} mono />
                    <KeyValue label="Default rate" value={fmtPct(mc.training_data.default_rate ?? 0)} mono />
                    <KeyValue label="Features used" value={String(mc.training_data.features_used)} mono />
                  </div>
                  <div>
                    <KeyValue label="Train" value={fmtNum(mc.training_data.split?.train ?? 0)} mono />
                    <KeyValue label="Calibration" value={fmtNum(mc.training_data.split?.calibration ?? 0)} mono />
                    <KeyValue label="Holdout" value={fmtNum(mc.training_data.split?.holdout ?? 0)} mono />
                    <KeyValue label="Missing employment" value={fmtPct((mc.training_data.missing_employment_length_pct ?? 0) / 100)} mono />
                  </div>
                </dl>
                <p className="mt-2 text-[11.5px] leading-relaxed text-faint">{mc.training_data.split_method}</p>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card className="p-6">
              <div className="eyebrow">Purpose</div>
              <div className="mt-3 space-y-5">
                <ListBlock title="Intended use" items={mc.intended_use} />
                <ListBlock title="Out of scope" items={mc.out_of_scope} tone="amber" />
              </div>
            </Card>
            <Card className="p-6">
              <div className="eyebrow">Controls</div>
              <div className="mt-3">
                <ListBlock title="Operating controls" items={mc.controls} />
              </div>
              <div className="mt-5 rounded-2xl bg-lime-soft px-4 py-3 text-[12px] leading-relaxed text-[#3F5F1F]">
                <strong className="font-semibold">Leakage guard.</strong> {mc.not_used_reason} Excluded:{' '}
                <span className="num font-medium">{mc.not_used_from_source.join(', ')}</span>.
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card className="p-6">
              <div className="eyebrow">Inputs</div>
              <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Model features</h3>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {mc.features.map((feature) => (
                  <span key={feature} className="rounded-full bg-canvas px-2.5 py-1 text-[11.5px] font-medium text-muted">
                    {mc.feature_labels[feature] ?? feature}
                  </span>
                ))}
              </div>
              <div className="mt-4 text-[11.5px] leading-relaxed text-faint">
                Categorical inputs are encoded with a fixed training-time map. Missing employment tenure is passed
                natively to LightGBM, never imputed with zero.
              </div>
            </Card>
            <Card className="p-6">
              <div className="eyebrow">Excluded attributes</div>
              <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Never model inputs</h3>
              <ul className="mt-3 space-y-2">
                {mc.excluded_attributes.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-muted">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
            <Card className="p-6">
              <div className="eyebrow">Limitations</div>
              <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Read with care</h3>
              <ul className="mt-3 space-y-2">
                {mc.limitations.map((item, index) => (
                  <li key={index} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-muted">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="eyebrow">Behavioural model</div>
                <h2 className="mt-1.5 font-display text-[1.65rem] leading-tight text-ink">{bw.name}</h2>
                <p className="mt-1 text-[13px] text-muted">
                  v{bw.version} · {bw.model_type} · target {bw.target} · horizon {bw.horizon}
                </p>
              </div>
              <Badge tone="green">Collections & retention</Badge>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
              {[
                ['AUC', bw.metrics.auc?.toFixed(4)],
                ['Gini', bw.metrics.gini?.toFixed(4)],
                ['KS', bw.metrics.ks?.toFixed(4)],
                ['Brier', bw.metrics.brier?.toFixed(4)],
                ['Log loss', bw.metrics.log_loss?.toFixed(4)],
                ['Mean PD', fmtPct(bw.metrics.mean_predicted_pd ?? 0, 2)],
                ['Observed', fmtPct(bw.metrics.observed_default_rate ?? 0, 2)],
                ['Holdout n', fmtNum(bw.training_data?.split?.holdout ?? 0)],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-2xl bg-canvas px-4 py-3">
                  <div className="text-[11px] text-faint">{label}</div>
                  <div className="num mt-1 text-[1.15rem] font-semibold leading-none text-ink">{value ?? '—'}</div>
                </div>
              ))}
            </div>
            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div>
                <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">Excluded</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {bw.excluded_attributes.map((item) => (
                    <span key={item} className="rounded-full bg-[#FBEAE8] px-2.5 py-1 text-[11.5px] font-medium text-[#8F2E26]">
                      {item}
                    </span>
                  ))}
                </div>
              </div>
              <div className="lg:col-span-2">
                <ListBlock title="Limitations" items={bw.limitations} tone="amber" />
              </div>
            </div>
          </Card>
        </div>
      )}

      {tab === 'fairness' && (
        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card className="p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="eyebrow">Underwriting</div>
                  <h2 className="mt-1.5 font-display text-[1.55rem] leading-tight text-ink">
                    {data.fairness.underwriting.attribute_label}
                  </h2>
                </div>
                <Badge tone={data.fairness.underwriting.four_fifths_pass ? 'green' : 'amber'}>
                  {data.fairness.underwriting.four_fifths_pass ? 'Passes four-fifths' : 'Below four-fifths'}
                </Badge>
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
                Approval-rate parity under {data.policy.version}. The attribute is excluded from the model; it is kept
                only in the holdout for outcome monitoring.
              </p>
              <div className="mt-4">
                <GroupTable groups={data.fairness.underwriting.groups} kind="underwriting" />
              </div>
              <p className="mt-3 text-[11.5px] leading-relaxed text-faint">{data.fairness.underwriting.note}</p>
            </Card>

            <Card className="p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="eyebrow">Behavioural</div>
                  <h2 className="mt-1.5 font-display text-[1.55rem] leading-tight text-ink">
                    {data.fairness.behavioural.attribute_label}
                  </h2>
                </div>
                <Badge tone={data.fairness.behavioural.four_fifths_pass ? 'green' : 'amber'}>
                  {data.fairness.behavioural.four_fifths_pass ? 'Passes four-fifths' : 'Below four-fifths'}
                </Badge>
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
                High-risk flag = top 20% of holdout accounts by calibrated next-month PD
                {data.fairness.behavioural.flag_threshold_pd
                  ? ` (PD ≥ ${fmtPct(data.fairness.behavioural.flag_threshold_pd)}).`
                  : '.'}
              </p>
              <div className="mt-4">
                <GroupTable groups={data.fairness.behavioural.groups} kind="behavioural" />
              </div>
              <p className="mt-3 text-[11.5px] leading-relaxed text-faint">{data.fairness.behavioural.note}</p>
            </Card>
          </div>

          <Card className="p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-light text-brand-dark">
                <Scale className="h-[18px] w-[18px]" />
              </span>
              <div>
                <div className="eyebrow">Methodology</div>
                <h2 className="mt-1 font-display text-[1.55rem] leading-tight text-ink">How fairness is screened</h2>
                <ul className="mt-3 space-y-2">
                  {data.fairness.methodology.map((item, index) => (
                    <li key={index} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-muted">
                      <span className="num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-canvas text-[10.5px] font-bold text-muted">
                        {index + 1}
                      </span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          <div className="rounded-2xl border border-line bg-white/60 px-5 py-4 text-[12px] leading-relaxed text-muted">
            <strong className="font-semibold text-ink">What this is not.</strong> Four-fifths screening is an
            early-warning signal. It does not test for disparate treatment, proxy discrimination or business necessity,
            and it is not legal advice. In a production bank, this pack would sit alongside independent validation,
            fair-lending review, BISG or self-reported demographic analysis where lawful, and documented compensating
            controls.
          </div>
        </div>
      )}

      {tab === 'data' && (
        <div className="mt-5 space-y-5">
          <Card className="overflow-hidden">
            <div className="px-6 pb-3 pt-6">
              <div className="eyebrow">Data quality</div>
              <h2 className="mt-1.5 font-display text-[1.55rem] leading-tight text-ink">Validation checks</h2>
              <p className="mt-1 text-[12.5px] text-muted">
                Checks run during training and embedded in the governance pack so the evidence travels with the model.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse">
                <thead>
                  <tr className="border-y border-line bg-canvas/60">
                    <th className="table-head px-6 py-2.5">Check</th>
                    <th className="table-head px-3 py-2.5">Status</th>
                    <th className="table-head px-6 py-2.5">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data_quality.map((row) => (
                    <tr key={row.check} className="border-b border-line/70 last:border-0">
                      <td className="px-6 py-3.5 text-[13px] font-semibold text-ink">{row.check}</td>
                      <td className="px-3 py-3.5">
                        <span
                          className={cx(
                            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold',
                            row.status === 'pass'
                              ? 'bg-brand-light text-brand-dark'
                              : row.status === 'warn'
                                ? 'bg-[#FBF3E2] text-[#8A5D0F]'
                                : 'bg-[#FBEAE8] text-[#8F2E26]',
                          )}
                        >
                          {row.status === 'pass' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                          {row.status === 'pass' ? 'Pass' : row.status === 'warn' ? 'Watch' : 'Fail'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-[13px] leading-relaxed text-muted">{row.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card className="p-6">
              <div className="eyebrow">Transparency</div>
              <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Dataset provenance</h3>
              <dl className="mt-3">
                <KeyValue label="Dataset" value={<span className="text-[12.5px]">{mc.training_data.name}</span>} />
                <KeyValue label="Licence" value={mc.training_data.license} />
                <KeyValue label="Rows" value={fmtNum(mc.training_data.rows)} mono />
                <KeyValue label="Default rate" value={fmtPct(mc.training_data.default_rate ?? 0)} mono />
                <KeyValue label="Holdout" value={fmtNum(mc.training_data.split?.holdout ?? 0)} mono />
              </dl>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">{mc.training_data.source_note}</p>
            </Card>
            <Card className="p-6">
              <div className="eyebrow">Behavioural data</div>
              <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">UCI Default of Credit Card Clients</h3>
              <dl className="mt-3">
                <KeyValue label="Dataset" value={<span className="text-[12.5px]">{bw.training_data.name}</span>} />
                <KeyValue label="Licence" value={bw.training_data.license ?? 'CC BY 4.0'} />
                <KeyValue label="Rows" value={fmtNum(bw.training_data.rows ?? 30000)} mono />
                <KeyValue label="Default rate" value={fmtPct(bw.training_data.default_rate ?? 0.2212)} mono />
                <KeyValue label="Holdout" value={fmtNum(bw.training_data.split?.holdout ?? 0)} mono />
              </dl>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">
                {bw.training_data.source_note ??
                  'Taiwanese credit-card clients (2005). Balances are converted from NT$ at an illustrative fixed rate for the demo; the target is next-month default.'}
              </p>
            </Card>
          </div>
        </div>
      )}

      {tab === 'policy' && (
        <div className="mt-5 space-y-5">
          <Card className="overflow-hidden">
            <div className="px-6 pb-3 pt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="eyebrow">Adverse action</div>
                  <h2 className="mt-1.5 font-display text-[1.55rem] leading-tight text-ink">Reason code library</h2>
                  <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">
                    Each decision draws its top adverse and positive drivers from exact TreeSHAP contributions. These
                    are the customer-facing titles used to render them.
                  </p>
                </div>
                <Badge tone="outline">{data.reason_codes.length} codes</Badge>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse">
                <thead>
                  <tr className="border-y border-line bg-canvas/60">
                    <th className="table-head px-6 py-2.5">Code</th>
                    <th className="table-head px-3 py-2.5">Feature</th>
                    <th className="table-head px-3 py-2.5">Adverse action</th>
                    <th className="table-head px-6 py-2.5">Positive factor</th>
                  </tr>
                </thead>
                <tbody>
                  {data.reason_codes.map((row) => (
                    <tr key={row.code} className="border-b border-line/70 last:border-0">
                      <td className="num px-6 py-3 text-[12px] font-semibold text-brand-dark">{row.code}</td>
                      <td className="px-3 py-3 text-[12.5px] text-muted">{row.label}</td>
                      <td className="px-3 py-3 text-[13px] text-ink">{row.adverse}</td>
                      <td className="px-6 py-3 text-[13px] text-muted">{row.favorable}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card className="p-6">
              <div className="eyebrow">Policy {data.policy.version}</div>
              <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Defaults & guardrails</h3>
              <dl className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                <div>
                  <KeyValue label="Approve cutoff" value={String(data.policy.defaults.approve_cutoff)} mono />
                  <KeyValue label="Review floor" value={String(data.policy.defaults.review_floor)} mono />
                  <KeyValue label="Max LTI (overlay)" value={fmtPct(data.policy.defaults.max_lti, 0)} mono />
                  <KeyValue label="Max PTI (overlay)" value={fmtPct(data.policy.defaults.max_pti, 0)} mono />
                  <KeyValue
                    label="Prior default blocks auto-approval"
                    value={data.policy.defaults.auto_decline_prior_default ? 'Yes' : 'No'}
                  />
                  <KeyValue label="Hard LTI cap" value={fmtPct(data.policy.defaults.hard_lti_cap, 0)} mono />
                </div>
                <div>
                  <KeyValue label="Hard PTI cap" value={fmtPct(data.policy.defaults.hard_pti_cap, 0)} mono />
                  <KeyValue label="Min credit history" value={`${data.policy.defaults.min_credit_history} yrs`} mono />
                  <KeyValue label="Min employment" value={`${data.policy.defaults.min_employment} yrs`} mono />
                  <KeyValue label="LGD" value={fmtPct(data.policy.defaults.lgd, 0)} mono />
                  <KeyValue label="Funding cost" value={fmtPct(data.policy.defaults.funding_cost_rate, 1)} mono />
                  <KeyValue label="Servicing cost" value={fmtPct(data.policy.defaults.servicing_cost_rate, 1)} mono />
                </div>
              </dl>
            </Card>

            <Card className="p-6">
              <div className="eyebrow">Pricing</div>
              <h3 className="mt-1 font-display text-[1.4rem] leading-tight text-ink">Grade bands</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-y border-line bg-canvas/60">
                      <th className="table-head px-3 py-2">Grade</th>
                      <th className="table-head px-3 py-2">Score band</th>
                      <th className="table-head px-3 py-2 text-right">APR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.policy.grade_bands.map((band) => (
                      <tr key={band.grade} className="border-b border-line/70 last:border-0">
                        <td className="px-3 py-2.5 text-[13px] font-semibold text-ink">Grade {band.grade}</td>
                        <td className="num px-3 py-2.5 text-[13px] text-muted">
                          {band.min_score}–{band.max_score}
                        </td>
                        <td className="num px-3 py-2.5 text-right text-[13px] font-medium text-ink">{fmtPct(band.apr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-[11.5px] leading-relaxed text-faint">
                Risk-based pricing grid applied after the policy decision. Referred applications show an indicative
                amount at the grade APR; declined applications receive no offer.
              </p>
            </Card>
          </div>
        </div>
      )}

      <div className="mt-5 flex items-center gap-2 text-[11.5px] text-faint">
        <ShieldCheck className="h-3.5 w-3.5" /> Governance pack generated{' '}
        {new Date(data.generated_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}.
      </div>
    </div>
  )
}
