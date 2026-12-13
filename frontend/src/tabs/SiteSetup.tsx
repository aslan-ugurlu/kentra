import type { ReactNode } from 'react'
import { ArrowRight, LoaderCircle, TriangleAlert } from 'lucide-react'
import MapPicker, { lstColor } from '../components/MapPicker'
import { Segmented } from '../components/ui'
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

function Field({ label, children, htmlFor, hint }: { label: string; children: ReactNode; htmlFor: string; hint?: string }) {
  return (
    <div>
      <label className="field-label flex justify-between" htmlFor={htmlFor}>
        <span>{label}</span>
        {hint && <span className="num font-normal text-subtle">{hint}</span>}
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

  const matchesResult = result && result.request.lat === form.lat && result.request.lon === form.lon ? result : null
  const districtLst = new Map((presets?.districts ?? []).map((d) => [d.id, d.lst_summer_c]))

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.015em] text-fg">{t('tabSetup')}</h1>
          <p className="mt-1 text-[13px] text-muted">{t('mapHint')}</p>
        </div>

        <section className="panel overflow-hidden">
          <h2 className="border-b border-line px-4 py-2.5 text-xs font-medium text-muted">{t('presets')}</h2>
          <ul className="divide-y divide-line">
            {(presets?.presets ?? []).map((p) => {
              const active = Math.abs(p.lat - form.lat) < 1e-6 && Math.abs(p.lon - form.lon) < 1e-6
              const lst = districtLst.get(p.pilot_id)
              return (
                <li key={p.id}>
                  <button
                    onClick={() => applyPreset(p)}
                    aria-current={active}
                    className={`group flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors ${
                      active ? 'bg-accent-soft' : 'hover:bg-surface-2'
                    }`}
                  >
                    <span
                      className="mt-1.5 size-2 shrink-0 rounded-full"
                      style={{ background: lst !== undefined ? lstColor(lst) : undefined }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[13px] font-medium text-fg">{pick({ tr: p.name_tr, en: p.name_en })}</span>
                        {lst !== undefined && <span className="num shrink-0 font-mono text-[11px] text-subtle">{fmt(lst, 1)}°</span>}
                      </span>
                      <span className="mt-0.5 block text-xs leading-snug text-muted">{pick({ tr: p.expected_tr, en: p.expected_en })}</span>
                    </span>
                  </button>
                </li>
              )
            })}
            {!presets && !apiDown && <li className="px-4 py-3 text-xs text-subtle">…</li>}
          </ul>
        </section>

        <form
          className="panel flex flex-col gap-4 p-4"
          onSubmit={(e) => {
            e.preventDefault()
            onAnalyze()
          }}
        >
          <h2 className="text-xs font-medium text-muted">{t('siteForm')}</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('lat')} htmlFor="lat">
              <input id="lat" className="field num font-mono" type="number" step="0.0001" min={-90} max={90} required
                value={form.lat} onChange={(e) => set('lat', Number(e.target.value))} />
            </Field>
            <Field label={t('lon')} htmlFor="lon">
              <input id="lon" className="field num font-mono" type="number" step="0.0001" min={-180} max={180} required
                value={form.lon} onChange={(e) => set('lon', Number(e.target.value))} />
            </Field>
          </div>
          <Field label={t('area')} htmlFor="area" hint={`${fmt(form.area_m2)} m²`}>
            <div className="flex items-center gap-3">
              <input type="range" min={500} max={50000} step={100} value={form.area_m2}
                onChange={(e) => set('area_m2', Number(e.target.value))} className="w-full accent-[var(--accent)]"
                aria-label={t('area')} />
              <input id="area" className="field num w-28 font-mono" type="number" min={100} max={200000} required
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
            <input id="budget" className="field num font-mono" type="number" min={0} step={10000} placeholder="—"
              value={form.budget_try ?? ''} onChange={(e) => set('budget_try', numOrNull(e.target.value))} />
          </Field>
          <div>
            <span className="field-label">{t('uncertainty')}</span>
            <Segmented
              label={t('uncertainty')}
              value={form.uncertainty_mode}
              onChange={(m) => set('uncertainty_mode', m)}
              options={[
                { value: 'nominal', label: t('nominal') },
                { value: 'conservative', label: t('conservative') },
              ]}
            />
          </div>

          {mode === 'engineer' && (
            <fieldset className="border-t border-dashed border-line-strong pt-4">
              <legend className="sr-only">{t('overrides')}</legend>
              <p className="mb-3 text-xs font-medium text-muted">{t('overrides')}</p>
              <div className="grid grid-cols-3 gap-2">
                <Field label={t('lstOverride')} htmlFor="lst">
                  <input id="lst" className="field num font-mono" type="number" step="0.1" min={10} max={75} placeholder="auto"
                    value={form.lst_summer_c ?? ''} onChange={(e) => set('lst_summer_c', numOrNull(e.target.value))} />
                </Field>
                <Field label={t('ndviOverride')} htmlFor="ndvi">
                  <input id="ndvi" className="field num font-mono" type="number" step="0.01" min={-0.2} max={1} placeholder="auto"
                    value={form.ndvi ?? ''} onChange={(e) => set('ndvi', numOrNull(e.target.value))} />
                </Field>
                <Field label={t('impOverride')} htmlFor="imp">
                  <input id="imp" className="field num font-mono" type="number" step="1" min={0} max={100} placeholder="auto"
                    value={form.impervious_pct ?? ''} onChange={(e) => set('impervious_pct', numOrNull(e.target.value))} />
                </Field>
              </div>
              <label className="mt-3 flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" className="accent-[var(--accent)]" checked={!!form.force_offline}
                  onChange={(e) => set('force_offline', e.target.checked)} />
                {t('forceOffline')}
              </label>
            </fieldset>
          )}

          <button type="submit" className="btn-primary h-10 w-full" disabled={loading}>
            {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            {loading ? t('analyzing') : t('analyze')}
            {!loading && <ArrowRight className="size-4" aria-hidden />}
          </button>
          {(error || apiDown) && (
            <p className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger/5 p-2.5 text-xs text-danger" role="alert">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{error ? `${t('error')}: ${error}` : t('apiOffline')}</span>
            </p>
          )}
        </form>
      </div>

      <div className="flex min-h-[480px] flex-col gap-2 lg:sticky lg:top-[108px] lg:h-[calc(100dvh-132px)]">
        <div className="panel relative flex-1 overflow-hidden">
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
          <div className="pointer-events-none absolute top-3 right-3 z-[500] rounded-md border border-line bg-surface/95 px-3 py-2 text-[11px] text-muted">
            <div className="mb-1.5 font-medium text-fg">{t('lstLegend')}</div>
            <div className="flex items-center gap-0.5">
              {['#2dd4bf', '#a3e635', '#facc15', '#fb923c', '#ef4444'].map((c) => (
                <span key={c} className="inline-block h-1.5 w-6 first:rounded-l-full last:rounded-r-full" style={{ background: c }} />
              ))}
            </div>
            <div className="num mt-1 flex justify-between font-mono text-[10px]">
              <span>32°C</span>
              <span>50°C</span>
            </div>
          </div>
        </div>
        <div className="num flex items-center justify-between px-0.5 font-mono text-[11px] text-subtle">
          <span>
            {form.lat.toFixed(4)}° N, {form.lon.toFixed(4)}° E
          </span>
          <span>{fmt(form.area_m2)} m²</span>
        </div>
      </div>
    </div>
  )
}
