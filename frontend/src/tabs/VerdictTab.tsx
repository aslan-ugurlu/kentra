import {
  Coins,
  Download,
  FileJson,
  FileSpreadsheet,
  Gauge,
  House,
  Layers,
  Leaf,
  LoaderCircle,
  ShieldCheck,
  Sprout,
  ThermometerSun,
  TreePine,
  TriangleAlert,
} from 'lucide-react'
import { Bar, Card, DataSourceBadge, KpiCard, VERDICT_STYLE, VerdictBadge, scoreColor } from '../components/ui'
import { exportCsv, exportJson } from '../export'
import { useI18n } from '../i18n'
import type { AnalyzeResponse, UncertaintyMode, ViewMode } from '../types'

export function EmptyState({ goSetup }: { goSetup: () => void }) {
  const { t } = useI18n()
  return (
    <div className="glass flex flex-col items-center gap-4 p-10 text-center">
      <Sprout className="size-10 text-emerald-400" aria-hidden />
      <p className="max-w-md text-sm text-slate-300">{t('noResult')}</p>
      <button className="btn-primary" onClick={goSetup}>
        {t('goSetup')}
      </button>
    </div>
  )
}

const LAYER_ICON = { canopy: TreePine, sub_canopy: Leaf, shrub: Sprout } as const

export default function VerdictTab({
  result,
  mode,
  loading,
  onUncertainty,
  goSetup,
}: {
  result: AnalyzeResponse | null
  mode: ViewMode
  loading: boolean
  onUncertainty: (m: UncertaintyMode) => void
  goSetup: () => void
}) {
  const { t, tx, pick, fmt } = useI18n()
  if (!result) return <EmptyState goSetup={goSetup} />

  const v = result.verdict
  const style = VERDICT_STYLE[v.code]
  const s = result.summary
  const m = result.metrics
  const site = result.site
  const eng = mode === 'engineer'
  const mixIds = new Set(result.species_mix.map((x) => x.id))

  return (
    <div className="flex flex-col gap-5">
      {/* Verdict band */}
      <section className={`glass relative overflow-hidden border ${style.band} p-5`} aria-live="polite">
        <div className="absolute inset-y-0 left-0 w-1.5" style={{ background: style.hex }} aria-hidden />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <VerdictBadge code={v.code} size="lg" />
              <h2 className={`text-xl font-bold ${style.text}`}>{tx(`verdictTitle_${v.code}`)}</h2>
            </div>
            <div className="text-sm text-slate-300">
              {result.request.label ?? `${result.request.lat}, ${result.request.lon}`}
              {site.pilot_name && (
                <span className="text-slate-500">
                  {' '}· {t('pilotProfile')}: {site.pilot_name} ({fmt(site.pilot_distance_km, 1)} km)
                </span>
              )}
            </div>
            <ul className="mt-1 flex flex-col gap-1">
              {v.reasons.map((r) => (
                <li key={r.code} className="flex items-start gap-2 text-sm text-slate-200">
                  <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${style.dot}`} aria-hidden />
                  <span>
                    {pick(r)}
                    {eng && <span className="ml-2 font-mono text-[10px] text-slate-500">{r.code}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col items-end gap-2">
            <DataSourceBadge mode={result.data_source} />
            <span className="text-xs text-slate-400">
              {t('confidence')}: <strong className="text-slate-200">{tx(`conf_${v.confidence}`)}</strong>
            </span>
            <div className="flex rounded-lg border border-white/10 bg-white/5 p-0.5" role="group" aria-label={t('uncertainty')}>
              {(['nominal', 'conservative'] as const).map((u) => (
                <button
                  key={u}
                  disabled={loading}
                  onClick={() => onUncertainty(u)}
                  aria-pressed={result.request.uncertainty_mode === u}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    result.request.uncertainty_mode === u ? 'bg-emerald-500 text-ink-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t(u)}
                </button>
              ))}
            </div>
            {loading && <LoaderCircle className="size-4 animate-spin text-emerald-300" aria-hidden />}
          </div>
        </div>
      </section>

      {s && m && (
        <>
          {/* KPI cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              icon={<ThermometerSun className="size-4" />}
              label={t('kpiCooling')}
              value={`−${fmt(s.cooling_lst_c, 1)}`}
              unit="°C"
              sub={`${t('kpiCoolingAir')}: −${fmt(s.cooling_air_c, 2)} °C`}
              accent="text-sky-300"
            />
            <KpiCard
              icon={<House className="size-4" />}
              label={t('kpiHouses')}
              value={fmt(s.households_equivalent)}
              unit={t('kpiHousesUnit')}
              sub={`${fmt(s.energy_kwh_y5)} kWh`}
              accent="text-amber-300"
            />
            <KpiCard
              icon={<Leaf className="size-4" />}
              label={t('kpiCarbon')}
              value={fmt(s.co2_5y_t, 1)}
              unit="t CO₂"
              sub={`${fmt(s.trees)} ${t('trees')}`}
            />
            <KpiCard
              icon={<ShieldCheck className="size-4" />}
              label={t('kpiSurvival')}
              value={fmt(s.survival_pct, 0)}
              unit="%"
              sub={t(result.request.uncertainty_mode)}
              accent={s.survival_pct >= 75 ? 'text-emerald-300' : s.survival_pct >= 50 ? 'text-amber-300' : 'text-rose-300'}
            />
          </div>

          {!eng && (
            <p className="glass p-4 text-sm leading-relaxed text-slate-300">
              {t('publicExplain')} {t('publicExplain2')}{' '}
              <strong className="text-sky-300">{fmt(s.cooling_lst_c, 1)} °C</strong> {t('publicExplain3')}{' '}
              <strong className="text-amber-300">{fmt(s.households_equivalent)}</strong> {t('publicExplain4')}
            </p>
          )}

          {/* Species mix */}
          <Card title={t('speciesMix')} icon={<Layers className="size-4" />}>
            <div className="grid gap-3 md:grid-cols-3">
              {result.species_mix.map((sp) => {
                const Icon = LAYER_ICON[sp.layer as keyof typeof LAYER_ICON] ?? Leaf
                return (
                  <article key={sp.id} className="flex flex-col gap-3 rounded-xl border border-white/10 bg-ink-900/60 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-emerald-300/80 uppercase">
                          <Icon className="size-3.5" aria-hidden />
                          {tx(`layer_${sp.layer}`)}
                        </div>
                        <h3 className="mt-1 text-lg font-bold text-white">{pick({ tr: sp.name_tr, en: sp.name_en })}</h3>
                        <p className="text-xs text-slate-400 italic">{sp.scientific_name}</p>
                      </div>
                      <div className="text-right">
                        <div className="num text-2xl font-bold text-emerald-300">{fmt(sp.share_pct, 0)}%</div>
                        <div className="num text-xs text-slate-400">
                          {fmt(sp.count)} {t('saplings')}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="mb-1 flex justify-between text-slate-400">
                          <span>{t('score')}</span>
                          <span className="num text-slate-200">{fmt(sp.score, 0)}</span>
                        </div>
                        <Bar value={sp.score} color={scoreColor(sp.score)} />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-slate-400">
                          <span>{t('survival')}</span>
                          <span className="num text-slate-200">{fmt(sp.survival_pct, 0)}%</span>
                        </div>
                        <Bar value={sp.survival_pct} color={scoreColor(sp.survival_pct)} />
                      </div>
                    </div>
                    <p className={`text-xs leading-relaxed ${sp.invasive ? 'text-amber-300' : 'text-slate-400'}`}>
                      {pick({ tr: sp.notes_tr, en: sp.notes_en })}
                    </p>
                  </article>
                )
              })}
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Plan & cost */}
            {result.plan && (
              <Card title={t('plan')} icon={<Coins className="size-4" />}>
                <dl className="grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-400">{t('plantedArea')}</dt>
                    <dd className="num font-semibold">{fmt(result.plan.planted_area_m2)} m²</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-400">{t('density')}</dt>
                    <dd className="num font-semibold">{fmt(result.plan.density_per_m2, 1)} /m²</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-400">{t('totalSaplings')}</dt>
                    <dd className="num font-semibold">{fmt(result.plan.saplings_total)}</dd>
                  </div>
                </dl>
                <div className="mt-4 rounded-xl border border-white/10 bg-ink-900/60 p-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-slate-400">{t('estCost')}</span>
                    <span className="num text-xl font-bold text-white">{fmt(result.plan.estimated_cost_try)} TL</span>
                  </div>
                  <ul className="mt-2 flex flex-col gap-1 text-xs">
                    {Object.entries(result.plan.cost_breakdown_try).map(([k, val]) => (
                      <li key={k} className="flex justify-between text-slate-400">
                        <span>{tx(`cost_${k}`)}</span>
                        <span className="num text-slate-300">{fmt(val)} TL</span>
                      </li>
                    ))}
                  </ul>
                  {result.plan.budget_coverage_pct !== null && (
                    <div className="mt-3">
                      <div className="mb-1 flex justify-between text-xs text-slate-400">
                        <span>{t('budgetCoverage')}</span>
                        <span className="num text-slate-200">{fmt(result.plan.budget_coverage_pct, 0)}%</span>
                      </div>
                      <Bar
                        value={result.plan.budget_coverage_pct}
                        color={result.plan.budget_coverage_pct >= 100 ? 'bg-emerald-400' : 'bg-amber-400'}
                      />
                    </div>
                  )}
                </div>
              </Card>
            )}

            {/* Core metrics (compact for public, full for engineer) */}
            <Card title={eng ? t('telemetry') : t('keyIndicators')} icon={<Gauge className="size-4" />}>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="text-xs text-slate-400">{t('uhiScore')}</div>
                  <div className="num text-2xl font-bold text-rose-300">{fmt(m.uhi_score, 0)}</div>
                  <Bar value={m.uhi_score} color="bg-rose-400" />
                </div>
                <div>
                  <div className="text-xs text-slate-400">{t('waterStress')}</div>
                  <div className="num text-2xl font-bold text-amber-300">{fmt(m.water_stress_index, 0)}</div>
                  <Bar value={m.water_stress_index} color="bg-amber-400" />
                </div>
                <div>
                  <div className="text-xs text-slate-400">{t('slope')}</div>
                  <div className={`num text-2xl font-bold ${m.slope_warning ? 'text-rose-300' : 'text-sky-300'}`}>
                    {fmt(m.slope_pct, 1)}%
                  </div>
                  <Bar value={(m.slope_pct / 30) * 100} color={m.slope_warning ? 'bg-rose-400' : 'bg-sky-400'} />
                </div>
              </div>
              {eng && (
                <table className="data-table mt-4">
                  <tbody className="num">
                    {[
                      ['LST summer', `${fmt(site.lst_summer_c, 1)} °C`, site.provenance.lst ?? site.provenance.surface],
                      ['Rural reference LST', `${fmt(site.rural_ref_c, 1)} °C`, site.provenance.rural_ref ?? site.provenance.surface],
                      ['ΔUHI', `${fmt(m.delta_uhi_c, 1)} °C`, ''],
                      ['NDVI', fmt(site.ndvi, 2), site.provenance.ndvi ?? site.provenance.surface],
                      ['Impervious', `${fmt(site.impervious_pct, 0)} %`, site.provenance.impervious ?? ''],
                      ['Water stress (nominal / conservative)', `${fmt(m.water_stress_index, 1)} / ${fmt(m.water_stress_index_conservative, 1)}`, ''],
                      ['Aridity index P/ET0', `${fmt(m.aridity_index, 3)} (${m.aridity_class})`, ''],
                      ['Annual precipitation', `${fmt(site.annual_precip_mm, 0)} mm`, site.provenance.climate],
                      ['ET0 (FAO-56)', `${fmt(site.et0_annual_mm, 0)} mm`, site.provenance.climate],
                      ['Summer Tmax (JJA mean)', `${fmt(site.summer_tmax_c, 1)} °C`, site.provenance.climate],
                      ['Winter Tmin (DJF mean)', `${fmt(site.winter_min_c, 1)} °C`, site.provenance.climate],
                      ['Solar radiation', `${fmt(site.solar_kwh_m2_day, 2)} kWh/m²·d`, site.provenance.climate],
                      ['Elevation', `${fmt(site.elevation_m, 0)} m`, site.provenance.elevation],
                      [
                        'DEM neighbours N/S/E/W',
                        site.neighbor_elevations_m
                          ? ['north', 'south', 'east', 'west'].map((k) => fmt(site.neighbor_elevations_m?.[k], 0)).join(' / ') + ' m'
                          : '—',
                        '100 m stencil',
                      ],
                      ['Slope', `${fmt(m.slope_pct, 1)} %`, site.provenance.elevation],
                      ['Heat need / cold need (1–5)', `${fmt(m.heat_need, 2)} / ${fmt(m.cold_need, 2)}`, site.climate_zone ?? ''],
                    ].map(([k, val, src]) => (
                      <tr key={k}>
                        <td className="text-slate-400">{k}</td>
                        <td className="font-medium whitespace-nowrap text-slate-100">{val}</td>
                        <td className="font-mono text-[10px] text-slate-500">{src}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>

          {result.warnings.length > 0 && (
            <Card title={t('warnings')} icon={<TriangleAlert className="size-4" />}>
              <ul className="flex flex-col gap-1.5 text-sm text-amber-200">
                {result.warnings.map((w, i) => (
                  <li key={`${w.code}-${i}`} className="flex items-start gap-2">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-400" aria-hidden />
                    {pick(w)}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {eng && (
            <Card
              title={t('matrix')}
              icon={<Layers className="size-4" />}
              actions={
                <div className="flex gap-2">
                  <button className="btn-ghost text-xs" onClick={() => exportJson(result)}>
                    <FileJson className="size-4" aria-hidden /> {t('exportJson')}
                  </button>
                  <button className="btn-ghost text-xs" onClick={() => exportCsv(result)}>
                    <FileSpreadsheet className="size-4" aria-hidden /> {t('exportCsv')}
                  </button>
                </div>
              }
            >
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Species</th>
                      <th>Layer</th>
                      <th>Score N</th>
                      <th>Score C</th>
                      <th>Surv. N</th>
                      <th>Surv. C</th>
                      <th>Drought</th>
                      <th>Heat</th>
                      <th>Rain</th>
                      <th>Cold</th>
                      <th>Slope</th>
                      <th>Irrig.</th>
                      <th>×Native</th>
                      <th>×Soil</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody className="num">
                    {result.species_matrix.map((sp) => (
                      <tr key={sp.id} className={mixIds.has(sp.id) ? 'bg-emerald-400/5' : ''}>
                        <td className="whitespace-nowrap">
                          <span className="font-medium text-slate-100">{pick({ tr: sp.name_tr, en: sp.name_en })}</span>{' '}
                          <span className="text-slate-500 italic">{sp.scientific_name}</span>
                        </td>
                        <td className="text-slate-400">{sp.layer}</td>
                        <td className="font-semibold">{fmt(sp.score_nominal, 1)}</td>
                        <td>{fmt(sp.score_conservative, 1)}</td>
                        <td>{fmt(sp.survival_nominal_pct, 0)}%</td>
                        <td>{fmt(sp.survival_conservative_pct, 0)}%</td>
                        {(['drought', 'heat', 'rainfall', 'cold', 'slope', 'irrigation'] as const).map((f) => (
                          <td key={f} className={sp.factors[f] < 0.5 ? 'text-rose-300' : sp.factors[f] < 0.85 ? 'text-amber-200' : 'text-slate-300'}>
                            {fmt(sp.factors[f], 2)}
                          </td>
                        ))}
                        <td>{fmt(sp.factors.native_multiplier, 2)}</td>
                        <td>{fmt(sp.factors.soil_multiplier, 2)}</td>
                        <td className="whitespace-nowrap">
                          {mixIds.has(sp.id) ? (
                            <span className="text-emerald-300">● {t('inMix')}</span>
                          ) : sp.excluded_reason ? (
                            <span className="text-slate-500">{tx(`excluded_${sp.excluded_reason}`)}</span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {v.code === 'GRAY' && v.reasons.some((r) => r.code === 'DATA_MISSING') && (
        <p className="glass p-4 text-sm text-slate-300">{t('grayHint')}</p>
      )}

      {!s && eng && (
        <div className="flex gap-2">
          <button className="btn-ghost text-xs" onClick={() => exportJson(result)}>
            <Download className="size-4" aria-hidden /> {t('exportJson')}
          </button>
        </div>
      )}

      <p className="text-xs text-slate-500">{pick({ tr: result.disclaimer_tr, en: result.disclaimer_en })}</p>
    </div>
  )
}
