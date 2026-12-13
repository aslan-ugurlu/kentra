import type { ReactNode } from 'react'
import { Crosshair, LoaderCircle, MapPin, Play, SlidersHorizontal, TriangleAlert, Wrench } from 'lucide-react'
import MapPicker from '../components/MapPicker'
import { Card } from '../components/ui'
import { useI18n } from '../i18n'
import type {
  AnalyzeRequest,
  AnalyzeResponse,
  Irrigation,
  Preset,
  PresetsResponse,
  SiteType,
  SoilType,
  ViewMode,
} from '../types'

const SITE_TYPES: SiteType[] = ['park', 'okul_bahcesi', 'refuj', 'bos_arsa', 'kampus']
const IRRIGATION: Irrigation[] = ['none', 'limited', 'regular']
const SOILS: SoilType[] = ['unknown', 'killi', 'kumlu', 'kirecli', 'kentsel_dolgu']

function Field({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor: string }) {
  return (
    <div>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
    </div>
  )
}

const numOrNull = (v: string): number | null => (v.trim() === '' ? null : Number(v))

export default function SiteSetup({
  form,
  setForm,
  presets,
  mode,
  loading,
  error,
  apiDown,
  result,
  onAnalyze,
}: {
  form: AnalyzeRequest
  setForm: (f: AnalyzeRequest | ((prev: AnalyzeRequest) => AnalyzeRequest)) => void
  presets: PresetsResponse | null
  mode: ViewMode
  loading: boolean
  error: string | null
  apiDown: boolean
  result: AnalyzeResponse | null
  onAnalyze: () => void
}) {
  const { t, tx, pick, fmt } = useI18n()
  const set = <K extends keyof AnalyzeRequest>(k: K, v: AnalyzeRequest[K]) => setForm((f) => ({ ...f, [k]: v }))

  const applyPreset = (p: Preset) =>
    setForm((f) => ({
      ...f,
      lat: p.lat,
      lon: p.lon,
      area_m2: p.area_m2,
      site_type: p.site_type,
      irrigation_access: p.irrigation_access,
      soil_type: p.soil_type,
      budget_try: p.budget_try,
      label: pick({ tr: p.name_tr, en: p.name_en }),
    }))

  const matchesResult =
    result && result.request.lat === form.lat && result.request.lon === form.lon ? result : null

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        <Card title={t('presets')} icon={<MapPin className="size-4" />}>
          <ul className="flex flex-col gap-2">
            {(presets?.presets ?? []).map((p) => {
              const active = Math.abs(p.lat - form.lat) < 1e-6 && Math.abs(p.lon - form.lon) < 1e-6
              return (
                <li key={p.id}>
                  <button
                    onClick={() => applyPreset(p)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-emerald-400/50 bg-emerald-400/10'
                        : 'border-white/5 bg-white/[0.02] hover:border-white/15 hover:bg-white/5'
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-100">{pick({ tr: p.name_tr, en: p.name_en })}</div>
                    <div className="mt-0.5 text-xs text-slate-400">{pick({ tr: p.expected_tr, en: p.expected_en })}</div>
                  </button>
                </li>
              )
            })}
            {!presets && !apiDown && <li className="text-sm text-slate-500">…</li>}
          </ul>
        </Card>

        <Card title={t('siteForm')} icon={<SlidersHorizontal className="size-4" />}>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              onAnalyze()
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('lat')} htmlFor="lat">
                <input id="lat" className="field num" type="number" step="0.0001" min={-90} max={90} required
                  value={form.lat} onChange={(e) => set('lat', Number(e.target.value))} />
              </Field>
              <Field label={t('lon')} htmlFor="lon">
                <input id="lon" className="field num" type="number" step="0.0001" min={-180} max={180} required
                  value={form.lon} onChange={(e) => set('lon', Number(e.target.value))} />
              </Field>
            </div>
            <Field label={`${t('area')} · ${fmt(form.area_m2)} m²`} htmlFor="area">
              <div className="flex items-center gap-3">
                <input id="area-range" type="range" min={500} max={50000} step={100} value={form.area_m2}
                  onChange={(e) => set('area_m2', Number(e.target.value))} className="w-full accent-emerald-400"
                  aria-label={t('area')} />
                <input id="area" className="field num w-28" type="number" min={100} max={200000} required
                  value={form.area_m2} onChange={(e) => set('area_m2', Number(e.target.value))} />
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('siteType')} htmlFor="site_type">
                <select id="site_type" className="field" value={form.site_type}
                  onChange={(e) => set('site_type', e.target.value as SiteType)}>
                  {SITE_TYPES.map((s) => <option key={s} value={s}>{tx(`site_${s}`)}</option>)}
                </select>
              </Field>
              <Field label={t('soil')} htmlFor="soil">
                <select id="soil" className="field" value={form.soil_type}
                  onChange={(e) => set('soil_type', e.target.value as SoilType)}>
                  {SOILS.map((s) => <option key={s} value={s}>{tx(`soil_${s}`)}</option>)}
                </select>
              </Field>
            </div>
            <Field label={t('irrigation')} htmlFor="irrigation">
              <select id="irrigation" className="field" value={form.irrigation_access}
                onChange={(e) => set('irrigation_access', e.target.value as Irrigation)}>
                {IRRIGATION.map((s) => <option key={s} value={s}>{tx(`irr_${s}`)}</option>)}
              </select>
            </Field>
            <Field label={t('budget')} htmlFor="budget">
              <input id="budget" className="field num" type="number" min={0} step={10000} placeholder="—"
                value={form.budget_try ?? ''} onChange={(e) => set('budget_try', numOrNull(e.target.value))} />
            </Field>
            <fieldset>
              <legend className="field-label">{t('uncertainty')}</legend>
              <div className="grid grid-cols-2 gap-2">
                {(['nominal', 'conservative'] as const).map((m) => (
                  <button type="button" key={m} onClick={() => set('uncertainty_mode', m)}
                    aria-pressed={form.uncertainty_mode === m}
                    className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                      form.uncertainty_mode === m
                        ? 'border-emerald-400/50 bg-emerald-400/10 text-emerald-200'
                        : 'border-white/10 text-slate-400 hover:text-slate-200'
                    }`}>
                    {t(m)}
                  </button>
                ))}
              </div>
            </fieldset>

            {mode === 'engineer' && (
              <fieldset className="rounded-xl border border-dashed border-white/10 p-3">
                <legend className="flex items-center gap-1.5 px-1 text-xs font-medium text-amber-300">
                  <Wrench className="size-3.5" aria-hidden /> {t('overrides')}
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  <Field label={t('lstOverride')} htmlFor="lst">
                    <input id="lst" className="field num" type="number" step="0.1" min={10} max={75} placeholder="auto"
                      value={form.lst_summer_c ?? ''} onChange={(e) => set('lst_summer_c', numOrNull(e.target.value))} />
                  </Field>
                  <Field label={t('ndviOverride')} htmlFor="ndvi">
                    <input id="ndvi" className="field num" type="number" step="0.01" min={-0.2} max={1} placeholder="auto"
                      value={form.ndvi ?? ''} onChange={(e) => set('ndvi', numOrNull(e.target.value))} />
                  </Field>
                  <Field label={t('impOverride')} htmlFor="imp">
                    <input id="imp" className="field num" type="number" step="1" min={0} max={100} placeholder="auto"
                      value={form.impervious_pct ?? ''} onChange={(e) => set('impervious_pct', numOrNull(e.target.value))} />
                  </Field>
                </div>
                <label className="mt-3 flex items-center gap-2 text-xs text-slate-300">
                  <input type="checkbox" className="accent-emerald-400" checked={!!form.force_offline}
                    onChange={(e) => set('force_offline', e.target.checked)} />
                  {t('forceOffline')}
                </label>
              </fieldset>
            )}

            <button type="submit" className="btn-primary mt-1 py-2.5" disabled={loading}>
              {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
              {loading ? t('analyzing') : t('analyze')}
            </button>
            {(error || apiDown) && (
              <p className="flex items-start gap-2 rounded-lg border border-rose-400/30 bg-rose-400/10 p-2 text-xs text-rose-200" role="alert">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>{error ? `${t('error')}: ${error}` : t('apiOffline')}</span>
              </p>
            )}
          </form>
        </Card>
      </div>

      <div className="flex min-h-[460px] flex-col gap-3 lg:sticky lg:top-16 lg:h-[calc(100dvh-6rem)]">
        <div className="glass relative flex-1 overflow-hidden p-1.5">
          <MapPicker
            lat={form.lat}
            lon={form.lon}
            areaM2={form.area_m2}
            districts={presets?.districts ?? []}
            uhiScore={matchesResult?.metrics?.uhi_score ?? null}
            verdict={matchesResult?.verdict.code ?? null}
            onPick={(lat, lon) => setForm((f) => ({ ...f, lat, lon, label: `${lat.toFixed(4)}, ${lon.toFixed(4)}` }))}
            pointLabel={form.label ?? t('selectedPoint')}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <Crosshair className="size-3.5 text-emerald-400" aria-hidden />
            {t('mapHint')}
          </span>
          <span className="flex items-center gap-1.5 font-mono">
            LST
            {['#2dd4bf', '#a3e635', '#facc15', '#fb923c', '#ef4444'].map((c) => (
              <span key={c} className="inline-block h-2 w-4 rounded-sm" style={{ background: c }} />
            ))}
            32→50 °C
          </span>
        </div>
      </div>
    </div>
  )
}
