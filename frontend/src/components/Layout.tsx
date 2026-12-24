import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  ArrowUpRight,
  BookOpen,
  Database,
  HeartHandshake,
  Menu,
  ScanSearch,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  X,
} from 'lucide-react'
import { api, type HealthResponse } from '../lib/api'
import { cx } from '../lib/format'

const NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      { to: '/decision', label: 'Decision Studio', icon: ScanSearch },
      { to: '/strategy', label: 'Strategy Lab', icon: SlidersHorizontal },
      { to: '/collections', label: 'Collections & Retention', icon: HeartHandshake },
    ],
  },
  {
    label: 'Assurance',
    items: [
      { to: '/governance', label: 'Governance', icon: ShieldCheck },
      { to: '/playground', label: 'API Playground', icon: Terminal },
      { to: '/case-study', label: 'Case Study', icon: BookOpen },
    ],
  },
]

function BrandMark() {
  return (
    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-lime text-forest-950 shadow-[0_0_0_4px_rgba(183,243,107,0.12)]">
      <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none" aria-hidden="true">
        <path d="M16 4l3.2 8.8L28 16l-8.8 3.2L16 28l-3.2-8.8L4 16l8.8-3.2L16 4z" fill="currentColor" />
      </svg>
    </div>
  )
}

function SidebarContent({ health, onNavigate }: { health: HealthResponse | null; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-2 pb-7 pt-1">
        <BrandMark />
        <div>
          <div className="font-display text-[1.65rem] leading-none tracking-tight text-white">Beacon</div>
          <div className="mt-1 text-[10.5px] font-medium uppercase tracking-[0.16em] text-white/45">
            Consumer Credit Decisioning
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-7 overflow-y-auto">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">
              {group.label}
            </div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cx(
                        'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition',
                        isActive
                          ? 'bg-white/[0.09] text-white'
                          : 'text-white/55 hover:bg-white/[0.05] hover:text-white/90',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={cx(
                            'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-lime transition',
                            isActive ? 'opacity-100' : 'opacity-0',
                          )}
                        />
                        <Icon className={cx('h-[18px] w-[18px] shrink-0', isActive ? 'text-lime' : 'text-white/45 group-hover:text-white/80')} />
                        {item.label}
                      </>
                    )}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.05] p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">Model status</span>
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-lime">
            <span
              className={cx(
                'h-1.5 w-1.5 rounded-full',
                health ? 'animate-pulseSoft bg-lime' : 'bg-danger',
              )}
            />
            {health ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className="mt-3 space-y-1.5 text-[12px] text-white/70">
          <div className="flex items-center justify-between gap-2">
            <span className="text-white/45">Underwriting</span>
            <span className="num font-medium">{health ? `v${health.underwriting_model.version}` : '—'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-white/45">Behavioural</span>
            <span className="num font-medium">{health ? `v${health.behavioural_model.version}` : '—'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-white/45">Policy</span>
            <span className="num font-medium">{health ? health.policy_version : '—'}</span>
          </div>
        </div>
        <div className="mt-3 border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/40">
          Public benchmark datasets. Demo environment — not a live bank book.
        </div>
      </div>
    </div>
  )
}

export default function Layout() {
  const [open, setOpen] = useState(false)
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const location = useLocation()

  useEffect(() => {
    let cancelled = false
    api
      .health()
      .then((data) => {
        if (!cancelled) setHealth(data)
      })
      .catch(() => {
        if (!cancelled) setHealth(null)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    setOpen(false)
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [location.pathname])

  const current = NAV_GROUPS.flatMap((group) => group.items).find((item) =>
    location.pathname.startsWith(item.to),
  )

  return (
    <div className="min-h-screen bg-canvas">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] bg-forest-900 p-5 lg:block">
        <SidebarContent health={health} />
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-forest-950/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] animate-rise bg-forest-900 p-5 shadow-lift">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent health={health} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line/70 bg-canvas/85 px-4 backdrop-blur-md md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-xl border border-line bg-white p-2 text-ink lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 text-[13px] text-muted sm:flex">
              <span className="text-faint">Beacon</span>
              <span className="text-line">/</span>
              <span className="font-medium text-ink">{current?.label ?? 'Decision Studio'}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[11.5px] font-medium text-muted sm:inline-flex">
              <Database className="h-3.5 w-3.5 text-brand" />
              Public benchmark data
            </span>
            <a
              href="/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-forest-900 px-3.5 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-forest-800"
            >
              API docs <ArrowUpRight className="h-3.5 w-3.5 text-lime" />
            </a>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1420px] px-4 py-7 md:px-8 md:py-9">
          <Outlet />
          <footer className="mt-12 flex flex-col gap-2 border-t border-line pt-6 text-[11.5px] leading-relaxed text-faint md:flex-row md:items-center md:justify-between">
            <span>
              Beacon is a portfolio demonstration built on public benchmark datasets (Kaggle Credit Risk Dataset, CC0;
              UCI Default of Credit Card Clients, CC BY 4.0).
            </span>
          </footer>
        </main>
      </div>
    </div>
  )
}
