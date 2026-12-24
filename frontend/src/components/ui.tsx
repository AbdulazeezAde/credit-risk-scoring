import type { ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { cx } from '../lib/format'
import type { DecisionType } from '../lib/api'

export const GRADE_COLORS: Record<string, string> = {
  A: '#0E7A5F',
  B: '#4FA98F',
  C: '#D9A441',
  D: '#D97B4A',
  E: '#C2453A',
}

export const DECISION_STYLES: Record<
  DecisionType,
  { bg: string; text: string; border: string; dot: string; soft: string; label: string }
> = {
  APPROVE: {
    bg: 'bg-brand',
    text: 'text-brand-dark',
    border: 'border-brand/25',
    dot: 'bg-brand',
    soft: 'bg-brand-light',
    label: 'Approve',
  },
  REFER: {
    bg: 'bg-warn',
    text: 'text-[#8A5D0F]',
    border: 'border-warn/30',
    dot: 'bg-warn',
    soft: 'bg-[#FBF3E2]',
    label: 'Refer',
  },
  DECLINE: {
    bg: 'bg-danger',
    text: 'text-[#8F2E26]',
    border: 'border-danger/25',
    dot: 'bg-danger',
    soft: 'bg-[#FBEAE8]',
    label: 'Decline',
  },
}

type Tone = 'neutral' | 'green' | 'lime' | 'amber' | 'red' | 'dark' | 'outline'

const TONES: Record<Tone, string> = {
  neutral: 'bg-canvas text-muted',
  green: 'bg-brand-light text-brand-dark',
  lime: 'bg-lime-soft text-[#3F6B12]',
  amber: 'bg-[#FBF3E2] text-[#8A5D0F]',
  red: 'bg-[#FBEAE8] text-[#8F2E26]',
  dark: 'bg-forest-900 text-lime',
  outline: 'border border-line bg-white text-muted',
}

export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: Tone
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Card({
  children,
  className,
  dark = false,
}: {
  children: ReactNode
  className?: string
  dark?: boolean
}) {
  return (
    <section className={cx(dark ? 'rounded-3xl bg-forest-900 text-white shadow-lift' : 'card', className)}>
      {children}
    </section>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <header className="mb-7 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="max-w-3xl">
        <div className="eyebrow mb-2">{eyebrow}</div>
        <h1 className="font-display text-[2.35rem] leading-[1.05] tracking-[-0.01em] text-ink md:text-[2.75rem]">
          {title}
        </h1>
        {description && <p className="mt-2.5 max-w-2xl text-[15px] leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  )
}

export function Loading({ label = 'Loading…', className }: { label?: string; className?: string }) {
  return (
    <div className={cx('flex items-center justify-center gap-3 py-16 text-sm text-muted', className)}>
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
      {label}
    </div>
  )
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-danger/20 bg-[#FBEAE8] p-5 text-sm text-[#8F2E26] sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-ghost !py-2 text-xs">
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      )}
    </div>
  )
}

export function ChartTooltip({ active, payload, label, formatter }: any) {
  if (!active || !payload || !payload.length) return null
  return (
    <div className="min-w-[150px] rounded-xl border border-white/10 bg-forest-950/95 px-3.5 py-2.5 text-xs text-white shadow-lift backdrop-blur">
      {label !== undefined && label !== null && <div className="mb-1.5 font-semibold text-white/60">{label}</div>}
      {payload.map((entry: any, index: number) => (
        <div key={index} className="flex items-center justify-between gap-5 py-0.5">
          <span className="flex items-center gap-1.5 text-white/75">
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: entry.color || entry.fill || entry.payload?.fill || '#B7F36B' }}
            />
            {entry.name}
          </span>
          <span className="num font-semibold">
            {formatter ? formatter(entry.value, entry.name, entry) : entry.value}
          </span>
        </div>
      ))}
    </div>
  )
}

export function ScoreScale({ score, min = 300, max = 850 }: { score: number; min?: number; max?: number }) {
  const bands: Array<{ grade: string; from: number; to: number }> = [
    { grade: 'E', from: 300, to: 605 },
    { grade: 'D', from: 605, to: 635 },
    { grade: 'C', from: 635, to: 660 },
    { grade: 'B', from: 660, to: 685 },
    { grade: 'A', from: 685, to: 850 },
  ]
  const span = max - min
  const markerPct = Math.min(100, Math.max(0, ((score - min) / span) * 100))
  return (
    <div>
      <div className="relative pt-5">
        <div
          className="absolute top-0 -translate-x-1/2 transition-all duration-500"
          style={{ left: `${markerPct}%` }}
        >
          <div className="num rounded-lg bg-forest-900 px-2 py-1 text-[11px] font-bold text-lime shadow-lift">
            {score}
          </div>
          <div className="mx-auto h-0 w-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-forest-900" />
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full">
          {bands.map((band) => (
            <div
              key={band.grade}
              style={{
                width: `${((band.to - band.from) / span) * 100}%`,
                background: GRADE_COLORS[band.grade],
              }}
              title={`Grade ${band.grade}: ${band.from}–${band.to}`}
            />
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-faint">
        <span className="num">{min}</span>
        <span className="flex items-center gap-2.5">
          {bands.map((band) => (
            <span key={band.grade} className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: GRADE_COLORS[band.grade] }} />
              {band.grade}
            </span>
          ))}
        </span>
        <span className="num">{max}</span>
      </div>
    </div>
  )
}

export function Meter({
  value,
  max,
  tone = 'brand',
  marker,
}: {
  value: number
  max: number
  tone?: 'brand' | 'amber' | 'red' | 'lime'
  marker?: number
}) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100))
  const colors: Record<string, string> = {
    brand: 'bg-brand',
    amber: 'bg-warn',
    red: 'bg-danger',
    lime: 'bg-lime-dark',
  }
  return (
    <div className="relative h-2 w-full overflow-visible rounded-full bg-canvas">
      <div className={cx('h-2 rounded-full transition-all duration-500', colors[tone])} style={{ width: `${pct}%` }} />
      {marker !== undefined && (
        <div
          className="absolute -top-1 h-4 w-0.5 rounded bg-forest-900/70"
          style={{ left: `${Math.min(100, Math.max(0, (marker / max) * 100))}%` }}
          title={`Cap: ${(marker * 100).toFixed(0)}%`}
        />
      )}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  hint?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-start justify-between gap-4 text-left"
    >
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-relaxed text-muted">{hint}</span>}
      </span>
      <span
        className={cx(
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition',
          checked ? 'bg-brand' : 'bg-line',
        )}
      >
        <span
          className={cx(
            'inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition',
            checked ? 'translate-x-[22px]' : 'translate-x-[3px]',
          )}
          style={{ height: 18, width: 18 }}
        />
      </span>
    </button>
  )
}

export function KeyValue({ label, value, mono = false }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cx('text-right text-sm font-medium text-ink', mono && 'num')}>{value}</dd>
    </div>
  )
}

export function InfoDot({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-xs leading-relaxed text-faint">
      <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-faint" />
      <span>{children}</span>
    </p>
  )
}
