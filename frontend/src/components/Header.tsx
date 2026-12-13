import type { ReactNode } from 'react'
import { Moon, Sun } from 'lucide-react'
import { useI18n, type DictKey } from '../i18n'
import type { Theme } from '../theme'
import type { Health, Lang, VerdictCode, ViewMode } from '../types'
import { DataSourceLabel, Segmented, VERDICT_STYLE } from './ui'

/** Mark: three stacked strokes = the three Miyawaki layers (canopy, sub-canopy, shrub). */
export function Logo({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" className="fill-fg" />
      <rect x="7" y="8.5" width="18" height="3.2" rx="1.6" className="fill-bg" />
      <rect x="9.5" y="14.4" width="13" height="3.2" rx="1.6" className="fill-bg" opacity="0.8" />
      <rect x="12" y="20.3" width="8" height="3.2" rx="1.6" className="fill-accent" />
    </svg>
  )
}

export interface TabDef<T extends string> {
  id: T
  key: DictKey
}

export default function Header<T extends string>({
  lang,
  setLang,
  mode,
  setMode,
  theme,
  setTheme,
  health,
  apiDown,
  tabs,
  tab,
  setTab,
  verdict,
}: {
  lang: Lang
  setLang: (l: Lang) => void
  mode: ViewMode
  setMode: (m: ViewMode) => void
  theme: Theme
  setTheme: (t: Theme) => void
  health: Health | null
  apiDown: boolean
  tabs: TabDef<T>[]
  tab: T
  setTab: (t: T) => void
  verdict: VerdictCode | null
}) {
  const { t } = useI18n()
  const controls: ReactNode = (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        label="View mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'public', label: t('modePublic') },
          { value: 'engineer', label: t('modeEngineer') },
        ]}
      />
      <Segmented
        label="Language"
        value={lang}
        onChange={setLang}
        options={[
          { value: 'tr', label: 'TR' },
          { value: 'en', label: 'EN' },
        ]}
      />
      <button
        type="button"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        className="btn-ghost size-8 px-0"
        aria-label={theme === 'dark' ? 'Light theme' : 'Dark theme'}
        title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
      >
        {theme === 'dark' ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
      </button>
    </div>
  )

  return (
    <header className="sticky top-0 z-[1000] border-b border-line bg-bg/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 pt-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Logo />
          <div className="leading-tight">
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold tracking-[0.12em] text-fg">KENTRA</span>
              <span className="text-xs text-subtle">{t('by')}</span>
            </div>
            <p className="hidden text-xs text-muted md:block">{t('tagline')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {apiDown ? (
            <span className="inline-flex items-center gap-2 text-xs text-danger">
              <span className="size-2 rounded-full bg-danger" /> API offline
            </span>
          ) : (
            health && <DataSourceLabel mode={health.data_source_mode} />
          )}
          {controls}
        </div>
      </div>
      <nav className="mx-auto mt-2 flex max-w-[1320px] gap-5 overflow-x-auto px-4 sm:px-6" role="tablist">
        {tabs.map(({ id, key }, i) => {
          const active = tab === id
          return (
            <button
              key={id}
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`relative flex shrink-0 items-center gap-2 py-2.5 text-[13px] transition-colors ${
                active ? 'font-medium text-fg' : 'text-muted hover:text-fg'
              }`}
            >
              <span className="num font-mono text-[11px] text-subtle">0{i + 1}</span>
              {t(key)}
              {id === 'verdict' && verdict && (
                <span className={`size-1.5 rounded-full ${VERDICT_STYLE[verdict].dot}`} aria-label={verdict} />
              )}
              {active && <span className="absolute inset-x-0 -bottom-px h-[2px] bg-fg" />}
            </button>
          )
        })}
      </nav>
    </header>
  )
}
