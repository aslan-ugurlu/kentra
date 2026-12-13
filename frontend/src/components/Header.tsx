import type { ReactNode } from 'react'
import { Languages, Users, Wrench } from 'lucide-react'
import { useI18n } from '../i18n'
import type { Health, Lang, ViewMode } from '../types'
import { DataSourceBadge } from './ui'

export function Logo({ className = 'size-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="kentra-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6ee7b7" />
          <stop offset="1" stopColor="#059669" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0a221b" stroke="rgb(255 255 255 / 0.1)" />
      <path d="M32 9c-9.5 9.5-15 18-15 26a15 15 0 0 0 30 0c0-8-5.5-16.5-15-26z" fill="url(#kentra-g)" />
      <path
        d="M32 22v33M32 37l-7-6.5M32 45.5l8-7"
        stroke="#03110d"
        strokeWidth="3.4"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="flex rounded-lg border border-white/10 bg-white/5 p-0.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
            value === o.value ? 'bg-emerald-500 text-ink-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default function Header({
  lang,
  setLang,
  mode,
  setMode,
  health,
  apiDown,
}: {
  lang: Lang
  setLang: (l: Lang) => void
  mode: ViewMode
  setMode: (m: ViewMode) => void
  health: Health | null
  apiDown: boolean
}) {
  const { t } = useI18n()
  return (
    <header className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-3 pt-5 pb-4 sm:px-6">
      <div className="flex items-center gap-3">
        <Logo />
        <div>
          <div className="flex items-baseline gap-2">
            <h1 className="text-2xl font-black tracking-[0.18em] text-white">KENTRA</h1>
            <span className="text-xs font-medium text-emerald-400/80">{t('by')}</span>
          </div>
          <p className="max-w-md text-xs text-slate-400">{t('tagline')}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {health && !apiDown && <DataSourceBadge mode={health.data_source_mode} />}
        {apiDown && (
          <span className="rounded-full border border-rose-400/30 bg-rose-400/10 px-2.5 py-1 text-[11px] text-rose-300">
            API offline
          </span>
        )}
        <Segmented
          label="View mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'public', label: <><Users className="size-3.5" aria-hidden />{t('modePublic')}</> },
            { value: 'engineer', label: <><Wrench className="size-3.5" aria-hidden />{t('modeEngineer')}</> },
          ]}
        />
        <Segmented
          label="Language"
          value={lang}
          onChange={setLang}
          options={[
            { value: 'tr', label: <><Languages className="size-3.5" aria-hidden />TR</> },
            { value: 'en', label: 'EN' },
          ]}
        />
      </div>
    </header>
  )
}
