import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError } from './api'
import { I18nContext, makeI18n } from './i18n'
import { PALETTES, ThemeContext, type Theme } from './theme'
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
import Header, { type TabDef } from './components/Header'
import Footer from './components/Footer'
import SiteSetup from './tabs/SiteSetup'
import VerdictTab from './tabs/VerdictTab'
import TimelineTab from './tabs/TimelineTab'
import CompareTab from './tabs/CompareTab'
import MethodologyTab from './tabs/MethodologyTab'

type TabId = 'setup' | 'verdict' | 'timeline' | 'compare' | 'method'

const TABS: TabDef<TabId>[] = [
  { id: 'setup', key: 'tabSetup' },
  { id: 'verdict', key: 'tabVerdict' },
  { id: 'timeline', key: 'tabTimeline' },
  { id: 'compare', key: 'tabCompare' },
  { id: 'method', key: 'tabMethod' },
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
  const [theme, setTheme] = useState<Theme>(() => loadLocal<Theme>('kentra.theme', 'dark'))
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
  const themeValue = useMemo(() => ({ theme, palette: PALETTES[theme] }), [theme])

  // Set the attribute synchronously so children that read CSS variables during their effects see the new theme.
  const applyTheme = useCallback((next: Theme) => {
    document.documentElement.dataset.theme = next
    localStorage.setItem('kentra.theme', JSON.stringify(next))
    setTheme(next)
  }, [])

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

  // While the API is unreachable, keep retrying so the page recovers once the backend starts.
  useEffect(() => {
    if (!apiDown) return
    const id = window.setInterval(() => {
      api
        .health()
        .then((h) => {
          setHealth(h)
          setApiDown(false)
          setError(null)
          return api.presets().then(setPresets)
        })
        .catch(() => undefined)
    }, 5000)
    return () => window.clearInterval(id)
  }, [apiDown])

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
        if (e instanceof ApiError) {
          // The API answered (e.g. HTTP 422 for invalid input): show the message, the server is not down.
          setError(e.status === 422 ? `${i18n.t('validationError')} — ${e.message}` : e.message)
        } else {
          setError(e instanceof Error ? e.message : String(e))
          setApiDown(true)
        }
      } finally {
        setLoading(false)
      }
    },
    [form, refreshHealth, i18n],
  )

  const setUncertainty = (m: UncertaintyMode) => {
    if (result) void runAnalysis({ uncertainty_mode: m }, null)
    else setForm((f) => ({ ...f, uncertainty_mode: m }))
  }

  return (
    <ThemeContext.Provider value={themeValue}>
      <I18nContext.Provider value={i18n}>
        <div className="flex min-h-dvh flex-col">
          <Header
            lang={lang}
            setLang={setLang}
            mode={mode}
            setMode={setMode}
            theme={theme}
            setTheme={applyTheme}
            health={health}
            apiDown={apiDown}
            tabs={TABS}
            tab={tab}
            setTab={setTab}
            verdict={result?.verdict.code ?? null}
          />

          <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6">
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
            {tab === 'timeline' && <TimelineTab result={result} mode={mode} goSetup={() => setTab('setup')} />}
            {tab === 'compare' && <CompareTab saved={saved} setSaved={setSaved} mode={mode} />}
            {tab === 'method' && <MethodologyTab result={result} health={health} />}
          </main>

          <Footer />
        </div>
      </I18nContext.Provider>
    </ThemeContext.Provider>
  )
}
