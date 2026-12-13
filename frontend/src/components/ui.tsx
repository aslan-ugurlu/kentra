import type { ReactNode } from 'react'
import { useI18n } from '../i18n'
import type { DataSourceMode, VerdictCode } from '../types'

export const VERDICT_STYLE: Record<VerdictCode, { dot: string; text: string; border: string; soft: string; varName: string }> = {
  GREEN: { dot: 'bg-v-green', text: 'text-v-green', border: 'border-v-green', soft: 'bg-v-green/10', varName: '--v-green' },
  YELLOW: { dot: 'bg-v-yellow', text: 'text-v-yellow', border: 'border-v-yellow', soft: 'bg-v-yellow/10', varName: '--v-yellow' },
  RED: { dot: 'bg-v-red', text: 'text-v-red', border: 'border-v-red', soft: 'bg-v-red/10', varName: '--v-red' },
  GRAY: { dot: 'bg-v-gray', text: 'text-v-gray', border: 'border-v-gray', soft: 'bg-v-gray/10', varName: '--v-gray' },
}

/** Resolve a verdict colour for non-CSS consumers (Leaflet, SVG). */
export function verdictHex(code: VerdictCode): string {
  return getComputedStyle(document.documentElement).getPropertyValue(VERDICT_STYLE[code].varName).trim() || '#16a34a'
}

export function VerdictBadge({ code }: { code: VerdictCode }) {
  const s = VERDICT_STYLE[code]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${s.soft} ${s.text}`}>
      <span className={`size-1.5 rounded-full ${s.dot}`} aria-hidden />
      {code}
    </span>
  )
}

export function DataSourceLabel({ mode }: { mode: DataSourceMode }) {
  const { tx } = useI18n()
  const dot = mode === 'LIVE_OPEN_METEO' ? 'bg-v-green' : mode === 'LOCAL_CACHED_DATASET' ? 'bg-v-yellow' : 'bg-v-gray'
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted" title={tx(`src_${mode}`)}>
      <span className="relative flex size-2">
        {mode === 'LIVE_OPEN_METEO' && (
          <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-40 motion-reduce:hidden ${dot}`} />
        )}
        <span className={`relative inline-flex size-2 rounded-full ${dot}`} />
      </span>
      <span className="font-mono text-[11px] text-fg">{mode}</span>
    </span>
  )
}

/** Section wrapper: plain title row + bordered panel. */
export function Section({
  title,
  description,
  actions,
  children,
  className = '',
  flush = false,
}: {
  title?: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  flush?: boolean
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            {title && <h2 className="text-[13px] font-semibold text-fg">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={flush ? '' : 'p-4'}>{children}</div>
    </section>
  )
}

/** Thin horizontal meter. */
export function Meter({ value, tone = 'accent' }: { value: number; tone?: 'accent' | 'warn' | 'danger' | 'muted' }) {
  const color = { accent: 'bg-accent', warn: 'bg-warn', danger: 'bg-danger', muted: 'bg-subtle' }[tone]
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-surface-2">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export const scoreTone = (score: number): 'accent' | 'warn' | 'danger' =>
  score >= 70 ? 'accent' : score >= 45 ? 'warn' : 'danger'

/**
 * Sparkline — adapted from the 21st.dev "Stats cards" component (hasral/dashral, MIT):
 * a stretched SVG path with a non-scaling stroke and an HTML end dot that stays round.
 */
export function Sparkline({
  data,
  band,
  className = '',
}: {
  data: number[]
  band?: number[]
  className?: string
}) {
  const W = 100
  const H = 32
  const all = band ? [...data, ...band] : data
  const low = Math.min(0, ...all)
  const high = Math.max(...all, 1e-9)
  const x = (i: number) => (data.length > 1 ? (i / (data.length - 1)) * W : W / 2)
  const y = (v: number) => H - ((v - low) / (high - low || 1)) * H
  const line = data.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ')
  const bandPath =
    band && band.length === data.length
      ? `${data.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ')} ${band
          .map((v, i) => `L${x(band.length - 1 - i)},${y(band[band.length - 1 - i] ?? v)}`)
          .join(' ')} Z`
      : null
  const last = data.length ? { left: (x(data.length - 1) / W) * 100, top: (y(data[data.length - 1] ?? 0) / H) * 100 } : null
  return (
    <div className={`relative ${className}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="size-full overflow-visible" aria-hidden>
        {bandPath && <path d={bandPath} fill="currentColor" opacity={0.14} />}
        <path
          d={line}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {last && (
        <span
          aria-hidden
          className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ring-2 ring-surface"
          style={{ left: `${last.left}%`, top: `${last.top}%` }}
        />
      )}
    </div>
  )
}

/** A KPI strip in the Plausible style: one bordered row, cells split by hairlines. */
export function StatStrip({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
      {children}
    </div>
  )
}

export function Stat({
  label,
  value,
  unit,
  sub,
  trend,
  band,
  trendClass = 'text-accent',
}: {
  label: string
  value: string
  unit?: string
  sub?: ReactNode
  trend?: number[]
  band?: number[]
  trendClass?: string
}) {
  return (
    <div className="flex flex-col gap-1 bg-surface px-4 py-3.5">
      <span className="eyebrow">{label}</span>
      <div className="flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-1">
          <span className="num text-[26px] leading-none font-semibold tracking-[-0.02em] text-fg">{value}</span>
          {unit && <span className="text-[13px] text-muted">{unit}</span>}
        </div>
        {trend && trend.length > 1 && <Sparkline data={trend} band={band} className={`h-8 w-24 shrink-0 ${trendClass}`} />}
      </div>
      {sub && <span className="num text-xs text-subtle">{sub}</span>}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  label: string
  disabled?: boolean
}) {
  return (
    <div className="inline-flex rounded-md border border-line-strong bg-surface-2 p-0.5" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(o.value)}
            aria-pressed={on}
            className={`flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              on ? 'bg-surface text-fg shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-line' : 'text-muted hover:text-fg'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
