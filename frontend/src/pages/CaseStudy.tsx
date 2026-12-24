import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Database,
  Lightbulb,
  Scale,
  ScanSearch,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { Badge, Card, PageHeader } from '../components/ui'

const TOC = [
  { id: 'problem', label: '01 · Problem & scope' },
  { id: 'data', label: '02 · Data & target' },
  { id: 'approach', label: '03 · Modelling approach' },
  { id: 'results', label: '04 · Results' },
  { id: 'explain', label: '05 · Explainability & policy' },
  { id: 'strategy', label: '06 · Strategy & experiments' },
  { id: 'collections', label: '07 · Collections & retention' },
  { id: 'fairness', label: '08 · Fairness & governance' },
  { id: 'limits', label: '09 · Limitations & next steps' },
]

function Section({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string
  eyebrow: string
  title: string
  children: ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <div className="eyebrow">{eyebrow}</div>
      <h2 className="mt-1.5 font-display text-[1.9rem] leading-[1.12] tracking-[-0.01em] text-ink">{title}</h2>
      <div className="mt-3.5 space-y-3.5 text-[14px] leading-[1.75] text-muted">{children}</div>
    </section>
  )
}

function Callout({
  title,
  children,
  tone = 'brand',
}: {
  title: string
  children: ReactNode
  tone?: 'brand' | 'lime' | 'amber'
}) {
  const tones = {
    brand: 'border-brand/20 bg-brand-light/60',
    lime: 'border-lime-dark/25 bg-lime-soft/70',
    amber: 'border-warn/25 bg-[#FBF3E2]',
  }
  const iconTones = {
    brand: 'text-brand-dark',
    lime: 'text-[#3F6B12]',
    amber: 'text-[#8A5D0F]',
  }
  return (
    <div className={`rounded-2xl border px-4 py-3.5 ${tones[tone]}`}>
      <div className={`flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] ${iconTones[tone]}`}>
        <Lightbulb className="h-4 w-4" /> {title}
      </div>
      <div className="mt-1.5 text-[13.5px] leading-relaxed text-ink/85">{children}</div>
    </div>
  )
}

function DataTable({
  headers,
  rows,
  highlightFirst = false,
}: {
  headers: string[]
  rows: Array<Array<ReactNode>>
  highlightFirst?: boolean
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[560px] border-collapse bg-white">
        <thead>
          <tr className="border-b border-line bg-canvas/70">
            {headers.map((header, index) => (
              <th key={index} className={`table-head px-4 py-2.5 ${index === 0 ? '' : 'text-right'}`}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr
              key={rowIndex}
              className={`border-b border-line/70 last:border-0 ${highlightFirst && rowIndex === 0 ? 'bg-brand-light/40' : ''}`}
            >
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className={`px-4 py-2.5 text-[13px] ${
                    cellIndex === 0 ? 'font-medium text-ink' : 'num text-right text-muted'
                  }`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const HERO_STATS = [
  { label: 'Underwriting AUC', value: '0.901' },
  { label: 'Baseline approval', value: '52.6%' },
  { label: 'Approved default', value: '5.95%' },
  { label: 'Expected profit', value: '$456K' },
]

export default function CaseStudy() {
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Assurance"
        title="Case study"
        description="How Beacon turns two public credit datasets into an end-to-end decisioning system: model, policy, economics, explanation, collections and governance."
        actions={
          <>
            <Link to="/decision" className="btn-ghost">
              <ScanSearch className="h-4 w-4" /> Try a decision
            </Link>
            <Link to="/strategy" className="btn-primary">
              <SlidersHorizontal className="h-4 w-4" /> Open Strategy Lab
            </Link>
          </>
        }
      />

      {/* Hero */}
      <Card dark className="relative overflow-hidden p-7 md:p-9">
        <div className="pointer-events-none absolute -right-28 -top-28 h-80 w-80 rounded-full bg-lime/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-brand/30 blur-3xl" />
        <div className="relative">
          <Badge tone="dark" className="!bg-white/10 !text-lime">
            <Sparkles className="h-3 w-3" /> Portfolio case study · Beacon Bank (fictional)
          </Badge>
          <h2 className="mt-4 max-w-3xl font-display text-[2.3rem] leading-[1.08] tracking-[-0.01em] text-white md:text-[2.9rem]">
            From application to action: a calibrated PD model, a policy layer that respects affordability, and a
            collections queue that knows who to call first.
          </h2>
          <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-white/65">
            Beacon is a working consumer credit decisioning platform, not a slide deck. It scores applications in real
            time with a LightGBM champion and exact TreeSHAP reason codes, simulates risk appetite on a 6,517-account
            holdout, sizes challenger experiments, and prioritises behavioural collections treatments — all behind one
            FastAPI service.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            {HERO_STATS.map((stat) => (
              <div key={stat.label} className="rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3.5">
                <div className="num text-[1.7rem] font-semibold leading-none text-lime">{stat.value}</div>
                <div className="mt-1.5 text-[11.5px] text-white/50">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* TOC */}
        <aside className="lg:col-span-3">
          <div className="sticky top-24">
            <div className="card p-5">
              <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-faint">
                <BookOpen className="h-4 w-4 text-brand" /> Contents
              </div>
              <nav className="mt-3 space-y-0.5">
                {TOC.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="block rounded-lg px-2.5 py-1.5 text-[12.5px] text-muted transition hover:bg-canvas hover:text-ink"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </div>
          </div>
        </aside>

        {/* Narrative */}
        <article className="space-y-11 lg:col-span-9">
          <Section id="problem" eyebrow="01" title="The problem is not just a model — it is a decision">
            <p>
              A credit risk hire is expected to do more than fit a classifier. They need to turn a probability of default
              into a decision that is priced for risk, affordable for the customer, defensible to a regulator and
              measurable in production. That full chain — <strong className="font-medium text-ink">score → policy →
              pricing → explanation → monitoring → treatment</strong> — is what Beacon demonstrates.
            </p>
            <p>
              The design brief was deliberately bank-like. A fictional consumer lender, Beacon Bank, receives
              unsecured personal-loan applications. The platform must decide in real time whether to approve, refer to a
              human underwriter or decline; assign a risk grade and APR; produce adverse action reason codes; estimate
              expected loss and profit; and keep a monitoring and governance pack current. A second model scores
              existing card accounts for next-month default so collections and retention teams can prioritise effort.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[
                {
                  icon: ScanSearch,
                  title: 'Underwrite',
                  text: 'Calibrated probability of default, policy overlay, risk-based pricing and exact reason codes.',
                },
                {
                  icon: SlidersHorizontal,
                  title: 'Optimise',
                  text: 'Policy simulation on a holdout, a profit frontier, and statistically sized challenger tests.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Assure',
                  text: 'Fairness screens, model card, data-quality checks, PSI, calibration and audit trail.',
                },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.title} className="rounded-2xl border border-line bg-white px-4 py-4 not-prose">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-light text-brand-dark">
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <div className="mt-2.5 text-[13.5px] font-semibold text-ink">{item.title}</div>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{item.text}</p>
                  </div>
                )
              })}
            </div>
          </Section>

          <Section id="data" eyebrow="02" title="Two public datasets, chosen for the job they can prove">
            <p>
              No proprietary bank data was available, so the project uses two well-known public benchmarks. Both are
              clearly labelled in the UI and README as public / simulated data, with a note that results are not a live
              bank book and economic assumptions are illustrative.
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-line bg-white p-5 not-prose">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-brand" />
                  <span className="text-[13.5px] font-semibold text-ink">Underwriting</span>
                </div>
                <div className="mt-1 text-[12.5px] font-medium text-muted">Kaggle Credit Risk Dataset · CC0</div>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">
                  32,581 simulated loan applications, 21.82% default. Eleven raw columns covering income, age, home
                  ownership, employment length, loan intent, amount, rate and grade. Eight become model features.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {['Income', 'Home ownership', 'Employment length', 'Loan amount', 'Loan intent', 'Prior default', 'Credit history', 'Loan-to-income'].map(
                    (item) => (
                      <span key={item} className="rounded-full bg-canvas px-2.5 py-1 text-[11px] font-medium text-muted">
                        {item}
                      </span>
                    ),
                  )}
                </div>
              </div>
              <div className="rounded-2xl border border-line bg-white p-5 not-prose">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-brand" />
                  <span className="text-[13.5px] font-semibold text-ink">Behavioural / collections</span>
                </div>
                <div className="mt-1 text-[12.5px] font-medium text-muted">UCI Default of Credit Card Clients · CC BY 4.0</div>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">
                  30,000 Taiwanese cardholders (2005), 22.12% next-month default. Six months of repayment status,
                  billed balances and payments become ten behavioural features. Balances are converted from NT$ to USD
                  at an illustrative fixed 32.5 for the demo.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {['Credit limit', 'Utilisation', 'Avg utilisation', 'Recent delinquency', 'Max delinquency', 'Delinquent months', 'Pay-to-bill', 'Payment ratio', 'Bill & payment'].map(
                    (item) => (
                      <span key={item} className="rounded-full bg-canvas px-2.5 py-1 text-[11px] font-medium text-muted">
                        {item}
                      </span>
                    ),
                  )}
                </div>
              </div>
            </div>
            <Callout title="Leakage guard" tone="lime">
              <span className="num font-medium">loan_grade</span> and <span className="num font-medium">loan_int_rate</span>{' '}
              are assigned by the lender after risk assessment, so using them as application features would leak the
              target. Both are excluded. Age is never passed to the underwriting model — it is retained only as a coarse
              band for fair-lending monitoring. In the behavioural data, sex, education, marriage and age are excluded
              as model inputs for the same reason.
            </Callout>
            <p>
              The split is stratified: 21,720 rows train, 4,344 calibrate and 6,517 form the untouched holdout. Every
              metric shown in the Strategy Lab is computed on that holdout. Preprocessing and WOE bins for the
              challenger are fit on train only.
            </p>
          </Section>

          <Section id="approach" eyebrow="03" title="A champion built for ranking and calibration, with a transparent challenger">
            <p>
              The champion is <strong className="font-medium text-ink">LightGBM</strong> with Platt scaling fit on a
              dedicated calibration split. Gradient-boosted trees handle non-linearities and interactions (income ×
              loan-to-income, employment × credit history) and missing employment tenure natively. The calibration
              step matters because the output is used directly in expected-loss and profit arithmetic: a model that
              ranks well but is over-confident would misprice risk.
            </p>
            <div className="rounded-2xl border border-line bg-white p-5 not-prose">
              <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">Scorecard scaling</div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 text-[13px] text-muted sm:grid-cols-3">
                <div className="rounded-xl bg-canvas px-3.5 py-2.5">
                  <div className="text-[11px] text-faint">Factor</div>
                  <div className="num mt-0.5 font-medium text-ink">20 / ln 2 = 28.8539</div>
                </div>
                <div className="rounded-xl bg-canvas px-3.5 py-2.5">
                  <div className="text-[11px] text-faint">Offset</div>
                  <div className="num mt-0.5 font-medium text-ink">660 − factor × ln 10 = 593.5614</div>
                </div>
                <div className="rounded-xl bg-canvas px-3.5 py-2.5">
                  <div className="text-[11px] text-faint">Score</div>
                  <div className="num mt-0.5 font-medium text-ink">offset − factor × ln(PD / (1 − PD))</div>
                </div>
              </div>
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
                A 20-point step doubles the odds of default. The resulting 300–850 score is what policy cutoffs and the
                grade grid operate on. The calibration split gives Platt slope ≈ 1.289 and intercept ≈ 0.403, correcting
                the tree ensemble's typical over-confidence.
              </p>
            </div>
            <p>
              A WOE-binned logistic scorecard is trained as a transparent challenger, alongside a raw logistic
              regression baseline. The champion earns its place on the holdout:
            </p>
            <DataTable
              highlightFirst
              headers={['Model', 'Role', 'AUC', 'Gini', 'KS', 'Brier', 'Log loss']}
              rows={[
                ['LightGBM + Platt', 'Champion', '0.9011', '0.8021', '0.6475', '0.0810', '0.2752'],
                ['WOE logistic scorecard', 'Challenger', '0.8142', '0.6283', '—', '0.1179', '—'],
                ['Raw logistic regression', 'Baseline', '≈ 0.79', '—', '—', '—', '—'],
              ]}
            />
            <p className="text-[12px] text-faint">
              Exact challenger figures for every column are available from{' '}
              <code className="num rounded bg-canvas px-1 py-0.5 text-[11px] text-ink">/api/monitoring</code> (and the API
              Playground). The WOE scorecard remains in the pack as the interpretable benchmark a validator would ask for.
            </p>
          </Section>

          <Section id="results" eyebrow="04" title="Results: strong separation, honest probabilities">
            <p>
              On the 6,517-account holdout the champion reaches <strong className="font-medium text-ink">AUC 0.9011</strong>{' '}
              and <strong className="font-medium text-ink">KS 0.6475</strong>. Mean predicted PD is 21.81% against an
              observed default rate of 21.82% — calibration is essentially exact at portfolio level. The behavioural
              model, a harder next-month prediction problem, reaches AUC 0.7813 on its 6,000-account holdout with mean PD
              22.58% versus 22.12% observed.
            </p>
            <div className="grid grid-cols-2 gap-3 not-prose sm:grid-cols-4">
              {[
                ['Gini', '0.8021', 'Underwriting holdout'],
                ['Brier', '0.0810', 'Calibrated PD'],
                ['Log loss', '0.2752', 'Calibrated PD'],
                ['Score PSI', '0.002', 'Train vs holdout'],
              ].map(([label, value, sub]) => (
                <div key={label} className="rounded-2xl border border-line bg-white px-4 py-3.5">
                  <div className="text-[11px] text-faint">{label}</div>
                  <div className="num mt-1 text-[1.5rem] font-semibold leading-none text-ink">{value}</div>
                  <div className="mt-1.5 text-[11px] text-muted">{sub}</div>
                </div>
              ))}
            </div>
            <p>
              Better ranking alone is not the goal; the calibrated PD feeds pricing, expected loss and the review
              threshold. That is why the monitoring pack includes predicted-vs-observed PD by decile, not just ROC. The
              behavioural champion shows the same discipline: AUC 0.7813, Gini 0.5627, KS 0.4273, Brier 0.1343 and log
              loss 0.4277.
            </p>
          </Section>

          <Section id="explain" eyebrow="05" title="Reason codes that add up — and a policy layer that can say no">
            <p>
              For every decision, reason codes come from LightGBM's{' '}
              <code className="num rounded bg-canvas px-1 py-0.5 text-[12px] text-ink">pred_contrib=True</code>, which
              returns exact TreeSHAP contributions in log-odds space. Each contribution is multiplied by the Platt slope
              and the score factor to express it in score points, then grouped into a small customer-facing library with
              human-readable titles. The same contributions power the global feature-importance chart, so local and
              global explanations are consistent.
            </p>
            <Callout title="Adverse action logic">
              A positive SHAP contribution pushes predicted default risk up, which lowers the score; it becomes an
              adverse reason with score impact{' '}
              <code className="num rounded bg-canvas px-1 py-0.5 text-[11.5px] text-ink">
                −factor × Platt_a × SHAP
              </code>
              . Negative contributions are favourable factors. The Decision Studio shows the top adverse drivers beside
              the top mitigants, with point impacts, so a declined applicant can see what would have changed the answer.
            </Callout>
            <p>
              The model is deliberately not the final decision-maker. Policy <strong className="font-medium text-ink">POL-2026.1</strong>{' '}
              sits above it with explicit, editable levers:
            </p>
            <DataTable
              headers={['Rule', 'Baseline', 'Effect']}
              rows={[
                ['Auto-approve cutoff', 'Score ≥ 640', 'Approve if all overlays pass'],
                ['Review floor', 'Score ≥ 600', '600–639, or failed overlay → human review'],
                ['Max loan-to-income', '40%', 'Overlay fail sends to review; 60% is a hard decline'],
                ['Max payment-to-income', '20%', 'Overlay fail sends to review; 35% is a hard decline'],
                ['Prior default', 'Blocks auto-approval', 'Routes to review even at a strong score'],
                ['Credit history', '≥ 2 years', 'Overlay requirement for auto-approval'],
                ['Employment tenure', '≥ 1 year', 'Unknown tenure is treated conservatively'],
              ]}
            />
            <p>
              Affordability is assessed at the grade APR, with a +3 pp stressed APR check. The offer logic is explicit:
              auto-approved applications receive the requested amount; referred applications get an indicative amount
              reduced to fit the affordability caps where possible; declined applications receive nothing. Every rule
              fires in a decision trace, so an underwriter can see exactly which overlay drove the outcome.
            </p>
            <div className="rounded-2xl border border-line bg-white p-5 not-prose">
              <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">Unit economics · 36-month basis</div>
              <div className="num mt-2.5 rounded-xl bg-forest-900 px-4 py-3 text-[13px] leading-relaxed text-lime">
                expected profit = APR × 0.54 × EAD − 3.5% × 0.54 × EAD − 1.2% × EAD − PD × 65% × EAD
              </div>
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
                Interest income is earned on average outstanding balance (54% of exposure). Funding costs 3.5%, servicing
                1.2% of exposure, and expected loss applies a 65% LGD to calibrated PD. No discounting, fees or operating
                overhead — a deliberately simple, transparent basis.
              </p>
            </div>
          </Section>

          <Section id="strategy" eyebrow="06" title="Strategy Lab: a frontier, not a single answer">
            <p>
              Risk appetite is a business choice, so the levers are exposed. Strategy Lab replays the holdout for any
              combination of cutoff, review floor, LTI/PTI overlays and prior-default treatment, and plots expected
              profit and approval rate across cutoffs from 560 to 730. Under the baseline, approval is 52.59% (3,427
              accounts), review 31.64% (2,062) and decline 15.77% (1,028). Approved actual default is 5.95% and expected
              profit is <strong className="font-medium text-ink">$456,020</strong> (1.42% margin) on $32.02M of approved
              volume.
            </p>
            <DataTable
              headers={['Policy', 'Approval', 'Weighted PD', 'Actual default', 'Expected profit', 'Volume']}
              rows={[
                ['Baseline (640 / 600 / 40% / 20% / prior blocks)', '52.59%', '5.22%', '5.95%', '$456,020', '$32.02M'],
                ['Growth (620 / 580 / 50% / 25% / prior allowed)', '66.46%', '7.51%', '7.43%', '$382,043', '$41.06M'],
                ['Conservative (660 / 620 / 35% / 18%)', '42.00%', '3.33%', '4.24%', '$394,521', '$25.47M'],
              ]}
            />
            <p>
              The Growth preset approves roughly fourteen points more of the book and adds about $9M of volume, but
              expected profit falls by around $74K as lower-quality accounts dilute margin. That is the central
              trade-off a lender must make explicitly. At the extremes, a 560 cutoff produces roughly −$533K of expected
              profit, while 730 yields about +$107K on 7.47% approval. The frontier makes the cost of volume visible
              rather than hiding it in a single “optimised” cutoff.
            </p>
            <Callout title="From policy change to evidence" tone="lime">
              The Experiment Planner sizes a challenger test before anything goes live. It uses a two-sided
              two-proportion z-test with a Bonferroni correction when more than one challenger is compared with control.
              Example: baseline approval 53.1%, relative MDE 5%, α 0.05, power 0.80, 1,500 eligible applications/day,
              two arms → 5,523 per arm, 11,046 total, roughly 8 days of traffic. For default-rate outcomes the guidance
              is to wait for the performance window to season and to pre-register the primary metric.
            </Callout>
            <div className="flex flex-wrap gap-2 not-prose">
              <Link to="/strategy" className="btn-primary !py-2 text-xs">
                Open Strategy Lab <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link to="/playground" className="btn-ghost !py-2 text-xs">
                Call the simulation API <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </Section>

          <Section id="collections" eyebrow="07" title="Collections & retention: behavioural risk becomes a contact queue">
            <p>
              The UCI behavioural model scores 1,300 positive-balance holdout accounts for next-month default. Each
              account is assigned to a segment from its recent delinquency and calibrated PD, then to a treatment with a
              cost and an illustrative recovery uplift. Priority combines balance percentile (40%), PD percentile (35%)
              and delinquency severity (25%) into a 0–100 score, banded P1 (≥ 75) through P4.
            </p>
            <div className="grid grid-cols-1 gap-3 not-prose sm:grid-cols-2">
              {[
                ['Recovery', 'pay_0 ≥ 3', 'Recovery specialist · $45 · +14 pp'],
                ['Collections', 'pay_0 1–2', 'Outbound call · $14 · +10 pp'],
                ['Early intervention', 'pay_0 ≤ 0 and PD ≥ 15%', 'Digital nudge · $1.50 · +6 pp'],
                ['Retention', 'Current, lower PD', 'Relationship outreach · $6 · +3 pp'],
              ].map(([name, rule, treatment]) => (
                <div key={name} className="rounded-2xl border border-line bg-white px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-ink">{name}</span>
                    <span className="num rounded-full bg-canvas px-2 py-0.5 text-[10.5px] text-muted">{rule}</span>
                  </div>
                  <div className="mt-2 text-[12.5px] text-muted">{treatment}</div>
                </div>
              ))}
            </div>
            <p>
              Treatment value is computed per account, not assumed: baseline recovery is{' '}
              <code className="num rounded bg-canvas px-1 py-0.5 text-[11.5px] text-ink">
                clamp(1 − PD × 0.80, 0.05, 1)
              </code>{' '}
              of balance; the treatment adds an illustrative uplift in percentage points, net of the treatment cost. The
              queue shows the highest-priority accounts first, with filters by segment and priority band, and a
              selected-account panel explaining the recommended treatment, its channel and expected net value.
            </p>
            <Callout title="Be honest about causality" tone="amber">
              Uplifts and costs are illustrative planning assumptions, not causal estimates from a randomised trial. The
              demo never claims otherwise. In a real bank, the next step would be a holdout-controlled contact experiment
              per segment to estimate incremental recovery before scaling any treatment.
            </Callout>
          </Section>

          <Section id="fairness" eyebrow="08" title="Fairness is monitored on outcomes, never fed into the model">
            <p>
              Protected attributes are excluded from both feature sets. To test whether the models nonetheless produce
              uneven outcomes, the holdout retains age band (underwriting) and sex (behavioural) as monitoring-only
              fields, and applies the four-fifths screening rule (minimum group rate ÷ maximum group rate ≥ 0.80).
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 not-prose">
              <div className="rounded-2xl border border-line bg-white p-5">
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-semibold text-ink">Underwriting · age band</span>
                  <Badge tone="green">Passes 4/5</Badge>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">
                  Minimum approval-rate ratio is approximately <strong className="text-ink">0.94</strong> across age
                  bands under the baseline policy, comfortably above the 0.80 screening floor. Bands above 39 have smaller
                  holdout counts, so uncertainty is wider than the point estimate suggests.
                </p>
              </div>
              <div className="rounded-2xl border border-line bg-white p-5">
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-semibold text-ink">Behavioural · sex</span>
                  <Badge tone="green">Passes 4/5</Badge>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">
                  Top-20% high-risk flag rate is roughly <strong className="text-ink">19.1% for female</strong> versus{' '}
                  <strong className="text-ink">21.3% for male</strong> accounts on the holdout — AIR ≈ 0.897.
                </p>
              </div>
            </div>
            <p>
              The Governance page documents intended use, out-of-scope uses, excluded attributes, operating controls,
              limitations, data-quality checks and the reason-code library. It states plainly that four-fifths screening
              is an early-warning signal, not a legal fair-lending opinion, and that production monitoring would add
              confidence intervals, multi-period tracking and disparate-treatment review.
            </p>
            <Callout title="Data quality">
              Checks cover schema completeness across 32,581 rows, target completeness, category-map consistency,
              missing employment tenure (2.75%, handled natively by LightGBM rather than imputed as zero), and PSI. Score
              PSI between train and holdout is 0.002. Because the holdout is a random split, PSI here is a pipeline
              sanity check, not evidence about drift in a live population.
            </Callout>
          </Section>

          <Section id="limits" eyebrow="09" title="What this project does not claim — and what I would do next">
            <p>
              A credible case study is explicit about its edges. Beacon runs on public benchmark datasets; the
              underwriting data is simulated and the behavioural data is a 2005 Taiwanese card portfolio. Currency
              conversion, recovery uplifts, treatment costs, LGD, funding cost and servicing cost are illustrative. The
              model outputs are not validated for any real lending decision.
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 not-prose">
              <div className="rounded-2xl border border-line bg-white p-5">
                <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">Limitations</div>
                <ul className="mt-2.5 space-y-2">
                  {[
                    'No bureau score, verified income, open-to-buy or macro variables.',
                    'LGD, timing and prepayment are simplified in the economics; no discounting.',
                    'Fairness screens use coarse single attributes on finite samples and are not legal advice.',
                    'Treatment uplifts are assumptions, not causal estimates.',
                    'Decision feed and strategy cache are in-memory demo state; there is no auth or PII store.',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[13px] leading-relaxed text-muted">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-line bg-white p-5">
                <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">Next steps in a real bank</div>
                <ul className="mt-2.5 space-y-2">
                  {[
                    'Out-of-time and vintage validation; PSI and calibration monitoring by grade each month.',
                    'Reject inference and swap-set analysis to correct for approved-only outcomes.',
                    'Champion/challenger tests with pre-registered primary metrics and guardrail metrics.',
                    'Randomised contact experiments to measure true incremental collections uplift.',
                    'Model-risk sign-off workflow, drift alerting, and reason-code versioning.',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[13px] leading-relaxed text-muted">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Section>

          <div className="flex flex-col gap-3 rounded-3xl bg-forest-900 px-6 py-6 text-white sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-display text-[1.6rem] leading-tight">See it working, not just described.</div>
              <div className="mt-1 text-[12.5px] text-white/55">
                Score an application, move the policy frontier, inspect the governance pack.
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/decision" className="btn-lime !py-2.5 text-xs">
                <ScanSearch className="h-4 w-4" /> Decision Studio
              </Link>
              <Link
                to="/governance"
                className="btn !border !border-white/15 !bg-white/5 !py-2.5 text-xs !text-white hover:!bg-white/10"
              >
                <Scale className="h-4 w-4 text-lime" /> Governance pack
              </Link>
            </div>
          </div>
        </article>
      </div>
    </div>
  )
}
