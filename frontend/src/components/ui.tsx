import type { ReactNode } from 'react'
import { Database, Wifi, WifiOff } from 'lucide-react'
import { useI18n } from '../i18n'
import type { DataSourceMode, VerdictCode } from '../types'

export const VERDICT_STYLE: Record<VerdictCode, { dot: string; band: string; text: string; hex: string }> = {
  GREEN: {
    dot: 'bg-verdict-green',
    band: 'border-verdict-green/40 bg-verdict-green/10',
    text: 'text-verdict-green',
    hex: '#22c55e',
  },
  YELLOW: {
    dot: 'bg-verdict-yellow',
    band: 'border-verdict-yellow/40 bg-verdict-yellow/10',
    text: 'text-verdict-yellow',
    hex: '#facc15',
  },
  RED: {
    dot: 'bg-verdict-red',
    band: 'border-verdict-red/40 bg-verdict-red/10',
    text: 'text-verdict-red',
    hex: '#f43f5e',
  },
  GRAY: {
    dot: 'bg-verdict-gray',
    band: 'border-verdict-gray/40 bg-verdict-gray/10',
    text: 'text-verdict-gray',
    hex: '#94a3b8',
  },
}

export function VerdictBadge({ code, size = 'sm' }: { code: VerdictCode; size?: 'sm' | 'lg' }) {
  const s = VERDICT_STYLE[code]
  const cls =
    size === 'lg' ? 'px-4 py-1.5 text-lg tracking-[0.2em]' : 'px-2 py-0.5 text-[11px] tracking-[0.15em]'
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border font-bold ${s.band} ${s.text} ${cls}`}
    >
      <span className={`size-2 rounded-full ${s.dot}`} aria-hidden />
      {code}
    </span>
  )
}

export function DataSourceBadge({ mode }: { mode: DataSourceMode }) {
  const { tx } = useI18n()
  const Icon = mode === 'LIVE_OPEN_METEO' ? Wifi : mode === 'LOCAL_CACHED_DATASET' ? Database : WifiOff
  const color =
    mode === 'LIVE_OPEN_METEO'
      ? 'text-emerald-300 border-emerald-400/30 bg-emerald-400/10'
      : mode === 'LOCAL_CACHED_DATASET'
        ? 'text-sky-300 border-sky-400/30 bg-sky-400/10'
        : 'text-slate-300 border-slate-400/30 bg-slate-400/10'
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${color}`}
      title={mode}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="font-mono">{mode}</span>
      <span className="hidden text-slate-400 sm:inline">· {tx(`src_${mode}`)}</span>
    </span>
  )
}

export function KpiCard({
  icon,
  label,
  value,
  unit,
  sub,
  accent = 'text-emerald-300',
}: {
  icon: ReactNode
  label: string
  value: string
  unit?: string
  sub?: string
  accent?: string
}) {
  return (
    <div className="glass flex flex-col gap-2 p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
        <span className={accent}>{icon}</span>
        {label}
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className={`num text-3xl font-bold ${accent}`}>{value}</span>
        {unit && <span className="text-sm text-slate-400">{unit}</span>}
      </div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  )
}

export function Card({
  title,
  icon,
  children,
  actions,
  className = '',
}: {
  title?: string
  icon?: ReactNode
  children: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <section className={`glass p-4 sm:p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && (
            <h2 className="section-title">
              {icon}
              {title}
            </h2>
          )}
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}

export function Bar({ value, color = 'bg-emerald-400' }: { value: number; color?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function scoreColor(score: number): string {
  if (score >= 75) return 'bg-emerald-400'
  if (score >= 55) return 'bg-lime-400'
  if (score >= 40) return 'bg-amber-400'
  return 'bg-rose-400'
}
