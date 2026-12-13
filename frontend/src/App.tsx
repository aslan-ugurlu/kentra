import { useCallback, useEffect, useMemo, useState } from 'react'
import { BookOpen, ChartColumn, GitCompare, MapPin, Sprout } from 'lucide-react'
import { api } from './api'
import { I18nContext, makeI18n, type DictKey } from './i18n'
import type {
  AnalyzeRequest,
  AnalyzeResponse,
  Health,
  Lang,
  PresetsResponse,
  SavedAnalysis,
  UncertaintyMode,
  ViewMode,
} from './types'
import Header from './components/Header'
import Footer from './components/Footer'
import SiteSetup from './tabs/SiteSetup'
import VerdictTab from './tabs/VerdictTab'
import TimelineTab from './tabs/TimelineTab'
import CompareTab from './tabs/CompareTab'
import MethodologyTab from './tabs/MethodologyTab'

type TabId = 'setup' | 'verdict' | 'timeline' | 'compare' | 'method'

const TABS: { id: TabId; key: DictKey; Icon: typeof MapPin }[] = [
  { id: 'setup', key: 'tabSetup', Icon: MapPin },
  { id: 'verdict', key: 'tabVerdict', Icon: Sprout },
  { id: 'timeline', key: 'tabTimeline', Icon: ChartColumn },
  { id: 'compare', key: 'tabCompare', Icon: GitCompare },
  { id: 'method', key: 'tabMethod', Icon: BookOpen },
]

export const DEFAULT_FORM: AnalyzeRequest = {
  lat: 41.039,
  lon: 28.8567,
  area_m2: 4000,
  site_type: 'park',
  irrigation_access: 'regular',
  soil_type: 'kentsel_dolgu',
  budget_try: 3_500_000,
  uncertainty_mode: 'nominal',
  label: 'İstanbul — Bağcılar Meydanı',
  lst_summer_c: null,
  ndvi: null,
  impervious_pct: null,
  force_offline: false,
}

const SAVED_KEY = 'kentra.saved.v1'
const MAX_SAVED = 12

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => loadLocal<Lang>('kentra.lang', 'tr'))
  const [mode, setMode] = useState<ViewMode>(() => loadLocal<ViewMode>('kentra.mode', 'public'))
  const [tab, setTab] = useState<TabId>('setup')
  const [form, setForm] = useState<AnalyzeRequest>(DEFAULT_FORM)
  const [result, setResult] = useState<AnalyzeResponse | null>(null)
  const [saved, setSaved] = useState<SavedAnalysis[]>(() => loadLocal<SavedAnalysis[]>(SAVED_KEY, []))
  const [presets, setPresets] = useState<PresetsResponse | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [apiDown, setApiDown] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const i18n = useMemo(() => makeI18n(lang), [lang])

  useEffect(() => {
    localStorage.setItem('kentra.lang', JSON.stringify(lang))
    document.documentElement.lang = lang
  }, [lang])
  useEffect(() => localStorage.setItem('kentra.mode', JSON.stringify(mode)), [mode])
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(saved))
    } catch {
      /* storage full — keep in memory */
    }
  }, [saved])

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [tab])

  const refreshHealth = useCallback(() => {
    api
      .health()
      .then((h) => {
        setHealth(h)
        setApiDown(false)
      })
      .catch(() => setApiDown(true))
  }, [])

  useEffect(() => {
    refreshHealth()
    api
      .presets()
      .then(setPresets)
      .catch(() => setApiDown(true))
  }, [refreshHealth])

  const runAnalysis = useCallback(
    async (overrides?: Partial<AnalyzeRequest>, goTo: TabId | null = 'verdict') => {
      const body = { ...form, ...overrides }
      if (overrides) setForm(body)
      setLoading(true)
      setError(null)
      try {
        const res = await api.analyze(body)
        setResult(res)
        const label = body.label?.trim() || `${body.lat.toFixed(3)}, ${body.lon.toFixed(3)}`
        setSaved((prev) => [{ id: res.analysis_id, label, result: res }, ...prev].slice(0, MAX_SAVED))
        if (goTo) setTab(goTo)
        refreshHealth()
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        setApiDown(true)
      } finally {
        setLoading(false)
      }
    },
    [form, refreshHealth],
  )

  const setUncertainty = (m: UncertaintyMode) => {
    if (result) void runAnalysis({ uncertainty_mode: m }, null)
    else setForm((f) => ({ ...f, uncertainty_mode: m }))
  }

  return (
    <I18nContext.Provider value={i18n}>
      <div className="flex min-h-dvh flex-col">
        <Header lang={lang} setLang={setLang} mode={mode} setMode={setMode} health={health} apiDown={apiDown} />

        <nav className="sticky top-0 z-[1000] border-b border-white/5 bg-ink-950/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 sm:px-6" role="tablist">
            {TABS.map(({ id, key, Icon }) => {
              const active = tab === id
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(id)}
                  className={`relative flex shrink-0 items-center gap-2 px-3 py-3 text-sm font-medium transition-colors ${
                    active ? 'text-emerald-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="size-4" aria-hidden />
                  {i18n.t(key)}
                  {id === 'verdict' && result && (
                    <span
                      className={`size-2 rounded-full ${
                        { GREEN: 'bg-verdict-green', YELLOW: 'bg-verdict-yellow', RED: 'bg-verdict-red', GRAY: 'bg-verdict-gray' }[
                          result.verdict.code
                        ]
                      }`}
                    />
                  )}
                  {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-emerald-400" />}
                </button>
              )
            })}
          </div>
        </nav>

        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-6 sm:py-8">
          {tab === 'setup' && (
            <SiteSetup
              form={form}
              setForm={setForm}
              presets={presets}
              mode={mode}
              loading={loading}
              error={error}
              apiDown={apiDown}
              result={result}
              onAnalyze={() => void runAnalysis()}
            />
          )}
          {tab === 'verdict' && (
            <VerdictTab
              result={result}
              mode={mode}
              loading={loading}
              onUncertainty={setUncertainty}
              goSetup={() => setTab('setup')}
            />
          )}
          {tab === 'timeline' && (
            <TimelineTab result={result} mode={mode} goSetup={() => setTab('setup')} />
          )}
          {tab === 'compare' && <CompareTab saved={saved} setSaved={setSaved} mode={mode} />}
          {tab === 'method' && <MethodologyTab result={result} health={health} />}
        </main>

        <Footer />
      </div>
    </I18nContext.Provider>
  )
}
