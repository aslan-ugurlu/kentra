import { FileJson, FileSpreadsheet, LoaderCircle } from 'lucide-react'
import {
  DataSourceLabel,
  Meter,
  Section,
  Segmented,
  Stat,
  StatStrip,
  VERDICT_STYLE,
  scoreTone,
} from '../components/ui'
import { exportCsv, exportJson } from '../export'
import { useI18n, type DictKey } from '../i18n'
import type { AnalyzeResponse, FieldSourceClass, UncertaintyMode, ViewMode } from '../types'

export function EmptyState({ goSetup }: { goSetup: () => void }) {
  const { t } = useI18n()
  return (
    <div className="panel flex flex-col items-start gap-3 p-8">
      <span className="font-mono text-xs text-subtle">— no analysis</span>
      <p className="max-w-md text-[13px] text-muted">{t('noResult')}</p>
      <button className="btn-ghost" onClick={goSetup}>
        {t('goSetup')}
      </button>
    </div>
  )
}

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
  const { t, tx, pick, fmt, lang } = useI18n()
  if (!result) return <EmptyState goSetup={goSetup} />

  const v = result.verdict
  const vs = VERDICT_STYLE[v.code]
  const s = result.summary
  const m = result.metrics
  const site = result.site
  const eng = mode === 'engineer'
  const cons = result.request.uncertainty_mode === 'conservative'
  const tl = result.timeline
  const mixIds = new Set(result.species_mix.map((x) => x.id))
  const reasonCodes = new Set(v.reasons.map((r) => r.code))
  const warnCodes = new Set(result.warnings.map((w) => w.code))
  const grayHint: DictKey | null =
    v.code !== 'GRAY'
      ? null
      : reasonCodes.has('INVALID_DATA') || reasonCodes.has('NON_FINITE_RESULT')
        ? 'grayHintInvalid'
        : reasonCodes.has('DATA_MISSING') && warnCodes.has('NO_VALID_CLIMATE')
          ? 'grayHintNoClimate'
          : reasonCodes.has('DATA_MISSING')
            ? 'grayHint'
            : null
  const pickSeries = (n: (p: (typeof tl)[number]) => number, c: (p: (typeof tl)[number]) => number) => ({
    trend: [0, ...tl.map(cons ? c : n)],
    band: [0, ...tl.map(cons ? n : c)],
  })

  return (
    <div className="flex flex-col gap-6">
      {/* Verdict header */}
      <section className={`panel border-l-[3px] ${vs.border}`} aria-live="polite">
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 p-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="truncate">{result.request.label ?? `${result.request.lat}, ${result.request.lon}`}</span>
              {site.pilot_name && (
                <span className="text-subtle">
                  · {t('pilotProfile')}: {site.pilot_name} ({fmt(site.pilot_distance_km, 1)} km ·{' '}
                  {t('src_class_PILOT_REPRESENTATIVE').toLocaleLowerCase(lang === 'tr' ? 'tr-TR' : 'en-US')})
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className={`font-mono text-[28px] leading-none font-semibold tracking-[-0.02em] ${vs.text}`}>{v.code}</span>
              <h1 className="text-xl font-semibold tracking-[-0.015em] text-fg">{tx(`verdictTitle_${v.code}`)}</h1>
            </div>
            <ul className="mt-3 flex flex-col gap-1.5">
              {v.reasons.map((r) => (
                <li key={r.code} className="flex items-start gap-2.5 text-[13px] text-fg">
                  <span className={`mt-[7px] size-1 shrink-0 rounded-full ${vs.dot}`} aria-hidden />
                  <span>
                    {pick(r)}
                    {eng && <span className="ml-2 font-mono text-[10.5px] text-subtle">{r.code}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <dl className="grid shrink-0 grid-cols-[auto_auto] items-center gap-x-4 gap-y-2 text-xs">
            <dt className="text-muted">{t('dataSource')}</dt>
            <dd>
              <DataSourceLabel mode={result.data_source} />
            </dd>
            <dt className="text-muted">{t('confidence')}</dt>
            <dd className="font-medium text-fg">{tx(`conf_${v.confidence}`)}</dd>
            <dt className="text-muted">{t('uncertainty')}</dt>
            <dd className="flex items-center gap-2">
              <Segmented
                label={t('uncertainty')}
                value={result.request.uncertainty_mode}
                onChange={onUncertainty}
                disabled={loading}
                options={[
                  { value: 'nominal', label: t('nominal') },
                  { value: 'conservative', label: t('conservativeShort') },
                ]}
              />
              {loading && <LoaderCircle className="size-3.5 animate-spin text-muted" aria-hidden />}
            </dd>
          </dl>
        </div>
      </section>

      {s && m && (
        <>
          <StatStrip>
            <Stat
              label={t('kpiCooling')}
              value={`−${fmt(s.cooling_lst_c, 1)}`}
              unit="°C"
              sub={`${t('kpiCoolingAir')} −${fmt(s.cooling_air_c, 2)} °C`}
              {...pickSeries((p) => p.lst_drop_c_nominal, (p) => p.lst_drop_c_conservative)}
              trendClass="text-[#2563eb] dark:text-[#60a5fa]"
            />
            <Stat
              label={t('kpiHouses')}
              value={fmt(s.households_equivalent)}
              unit={t('kpiHousesUnit')}
              sub={`${fmt(s.energy_kwh_y5)} kWh/${t('yearShort')}`}
              {...pickSeries((p) => p.energy_kwh_nominal, (p) => p.energy_kwh_conservative)}
              trendClass="text-warn"
            />
            <Stat
              label={t('kpiCarbon')}
              value={fmt(s.co2_5y_t, 1)}
              unit="t CO₂"
              sub={`${fmt(s.trees)} ${t('trees')}`}
              {...pickSeries((p) => p.co2_cum_t_nominal, (p) => p.co2_cum_t_conservative)}
            />
            <Stat
              label={t('kpiSurvival')}
              value={fmt(s.survival_pct, 0)}
              unit="%"
              sub={t(result.request.uncertainty_mode)}
              trend={[100, ...tl.map((p) => (cons ? p.survival_pct_conservative : p.survival_pct_nominal))]}
              trendClass={s.survival_pct >= 75 ? 'text-accent' : s.survival_pct >= 50 ? 'text-warn' : 'text-danger'}
            />
          </StatStrip>

          {!eng && (
            <p className="max-w-3xl text-[15px] leading-relaxed text-muted">
              {t('publicExplain')} {t('publicExplain2')} <strong className="font-semibold text-fg">{fmt(s.cooling_lst_c, 1)} °C</strong>{' '}
              {t('publicExplain3')} <strong className="font-semibold text-fg">{fmt(s.households_equivalent)}</strong> {t('publicExplain4')}
            </p>
          )}

          {/* Species mix */}
          <Section title={t('speciesMix')} description={t('speciesMixDesc')} flush>
            <div className="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
              {result.species_mix.map((sp) => (
                <article key={sp.id} className="flex flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-muted">{tx(`layer_${sp.layer}`)}</div>
                      <h3 className="mt-1 text-base font-semibold text-fg">{pick({ tr: sp.name_tr, en: sp.name_en })}</h3>
                      <p className="text-xs text-subtle italic">{sp.scientific_name}</p>
                    </div>
                    <div className="text-right">
                      <div className="num text-xl font-semibold text-fg">{fmt(sp.share_pct, 0)}%</div>
                      <div className="num text-xs text-subtle">
                        {fmt(sp.count)} {t('saplings')}
                      </div>
                    </div>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    <dt className="flex justify-between text-muted">
                      {t('score')} <span className="num text-fg">{fmt(sp.score, 0)}</span>
                    </dt>
                    <dt className="flex justify-between text-muted">
                      {t('survival')} <span className="num text-fg">{fmt(sp.survival_pct, 0)}%</span>
                    </dt>
                    <dd>
                      <Meter value={sp.score} tone={scoreTone(sp.score)} />
                    </dd>
                    <dd>
                      <Meter value={sp.survival_pct} tone={scoreTone(sp.survival_pct)} />
                    </dd>
                  </dl>
                  <p className={`text-xs leading-relaxed ${sp.invasive ? 'text-warn' : 'text-muted'}`}>
                    {pick({ tr: sp.notes_tr, en: sp.notes_en })}
                  </p>
                </article>
              ))}
            </div>
          </Section>

          <div className="grid gap-6 lg:grid-cols-2">
            {result.plan && (
              <Section title={t('plan')}>
                <dl className="grid grid-cols-3 gap-4">
                  {[
                    [t('plantedArea'), `${fmt(result.plan.planted_area_m2)} m²`],
                    [t('density'), `${fmt(result.plan.density_per_m2, 1)} /m²`],
                    [t('totalSaplings'), fmt(result.plan.saplings_total)],
                  ].map(([k, val]) => (
                    <div key={k}>
                      <dt className="text-xs text-muted">{k}</dt>
                      <dd className="num mt-0.5 text-[15px] font-semibold text-fg">{val}</dd>
                    </div>
                  ))}
                </dl>
                <table className="data-table num mt-4">
                  <tbody>
                    {Object.entries(result.plan.cost_breakdown_try).map(([k, val]) => (
                      <tr key={k}>
                        <td className="px-0 text-muted">{tx(`cost_${k}`)}</td>
                        <td className="px-0 text-right font-mono text-fg">{fmt(val)} TL</td>
                      </tr>
                    ))}
                    <tr>
                      <td className="px-0 font-medium text-fg">{t('estCost')}</td>
                      <td className="px-0 text-right font-mono text-[15px] font-semibold text-fg">
                        {fmt(result.plan.estimated_cost_try)} TL
                      </td>
                    </tr>
                  </tbody>
                </table>
                {result.plan.budget_coverage_pct !== null && (
                  <div className="mt-3">
                    <div className="mb-1.5 flex justify-between text-xs text-muted">
                      <span>{t('budgetCoverage')}</span>
                      <span className="num text-fg">{fmt(result.plan.budget_coverage_pct, 0)}%</span>
                    </div>
                    <Meter value={result.plan.budget_coverage_pct} tone={result.plan.budget_coverage_pct >= 100 ? 'accent' : 'warn'} />
                  </div>
                )}
              </Section>
            )}

            <Section title={eng ? t('telemetry') : t('keyIndicators')}>
              <div className="grid grid-cols-3 gap-4">
                {[
                  { label: t('uhiScore'), val: fmt(m.uhi_score, 0), bar: m.uhi_score, tone: 'danger' as const },
                  { label: t('waterStress'), val: fmt(m.water_stress_index, 0), bar: m.water_stress_index, tone: 'warn' as const },
                  {
                    label: t('slope'),
                    val: `${fmt(m.slope_pct, 1)}%`,
                    bar: (m.slope_pct / 30) * 100,
                    tone: m.slope_warning ? ('danger' as const) : ('muted' as const),
                  },
                ].map((k) => (
                  <div key={k.label}>
                    <div className="text-xs text-muted">{k.label}</div>
                    <div className="num mt-0.5 mb-2 text-[22px] leading-none font-semibold text-fg">{k.val}</div>
                    <Meter value={k.bar} tone={k.tone} />
                  </div>
                ))}
              </div>
              {eng && (
                <table className="data-table num mt-5">
                  <tbody>
                    {[
                      ['LST summer', `${fmt(site.lst_summer_c, 1)} °C`, site.provenance.lst ?? site.provenance.surface],
                      ['Rural reference LST', `${fmt(site.rural_ref_c, 1)} °C`, site.provenance.rural_ref ?? site.provenance.surface],
                      ['ΔUHI', `${fmt(m.delta_uhi_c, 1)} °C`, ''],
                      ['NDVI', fmt(site.ndvi, 2), site.provenance.ndvi ?? site.provenance.surface],
                      ['Impervious', `${fmt(site.impervious_pct, 0)} %`, site.provenance.impervious ?? (site.field_sources?.impervious_pct === 'MODEL_ASSUMPTION' ? 'ASSUMED: site type default' : site.provenance.surface)],
                      ['Water stress N / C', `${fmt(m.water_stress_index, 1)} / ${fmt(m.water_stress_index_conservative, 1)}`, ''],
                      ['Aridity index P/ET0', `${fmt(m.aridity_index, 3)} · ${m.aridity_class}`, ''],
                      ['Annual precipitation', `${fmt(site.annual_precip_mm, 0)} mm`, site.provenance.climate],
                      ['ET0 (FAO-56)', `${fmt(site.et0_annual_mm, 0)} mm`, site.provenance.climate],
                      ['Summer Tmax (JJA)', `${fmt(site.summer_tmax_c, 1)} °C`, site.provenance.climate],
                      ['Winter Tmin (DJF)', `${fmt(site.winter_min_c, 1)} °C`, site.provenance.climate],
                      ['Solar radiation', `${fmt(site.solar_kwh_m2_day, 2)} kWh/m²·d`, site.provenance.climate],
                      ['Elevation', `${fmt(site.elevation_m, 0)} m`, site.provenance.elevation],
                      [
                        'DEM N / S / E / W',
                        site.neighbor_elevations_m
                          ? ['north', 'south', 'east', 'west'].map((k) => fmt(site.neighbor_elevations_m?.[k], 0)).join(' / ') + ' m'
                          : '—',
                        '100 m stencil',
                      ],
                      ['Slope', `${fmt(m.slope_pct, 1)} %`, site.provenance.elevation],
                      ['Heat / cold need (1–5)', `${fmt(m.heat_need, 2)} / ${fmt(m.cold_need, 2)}`, site.climate_zone ?? ''],
                    ].map(([k, val, src]) => (
                      <tr key={k}>
                        <td className="pl-0 text-muted">{k}</td>
                        <td className="font-mono whitespace-nowrap text-fg">{val}</td>
                        <td className="pr-0 font-mono text-[10.5px] text-subtle">{src}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
          </div>

        </>
      )}

      {grayHint && <p className="panel p-4 text-[13px] text-muted">{t(grayHint)}</p>}

      {result.warnings.length > 0 && (
        <Section title={t('warnings')}>
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {result.warnings.map((w, i) => (
              <li key={`${w.code}-${i}`} className="flex items-start gap-2.5 text-fg">
                <span className="mt-[7px] size-1 shrink-0 rounded-full bg-warn" aria-hidden />
                <span>
                  {pick(w)}
                  {eng && <span className="ml-2 font-mono text-[10.5px] text-subtle">{w.code}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <DataProvenance result={result} eng={eng} />

      {eng && result.species_matrix.length > 0 && (
        <Section
          title={t('matrix')}
          flush
          actions={
            <div className="flex gap-2">
              <button className="btn-ghost h-8 text-xs" onClick={() => exportJson(result)}>
                <FileJson className="size-3.5" aria-hidden /> {t('exportJson')}
              </button>
              <button className="btn-ghost h-8 text-xs" onClick={() => exportCsv(result)}>
                <FileSpreadsheet className="size-3.5" aria-hidden /> {t('exportCsv')}
              </button>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="data-table num">
              <thead>
                <tr>
                  {['Species', 'Layer', 'Score N', 'Score C', 'Surv. N', 'Surv. C', 'Drought', 'Heat', 'Rain', 'Cold', 'Slope', 'Irrig.', '×Native', '×Soil', 'Status'].map(
                    (h) => (
                      <th key={h}>{h}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {result.species_matrix.map((sp) => (
                  <tr key={sp.id} className={mixIds.has(sp.id) ? 'bg-accent-soft' : ''}>
                    <td className="whitespace-nowrap">
                      <span className="font-medium text-fg">{pick({ tr: sp.name_tr, en: sp.name_en })}</span>{' '}
                      <span className="text-subtle italic">{sp.scientific_name}</span>
                    </td>
                    <td className="text-muted">{sp.layer}</td>
                    <td className="font-mono font-semibold">{fmt(sp.score_nominal, 1)}</td>
                    <td className="font-mono">{fmt(sp.score_conservative, 1)}</td>
                    <td className="font-mono">{fmt(sp.survival_nominal_pct, 0)}%</td>
                    <td className="font-mono">{fmt(sp.survival_conservative_pct, 0)}%</td>
                    {(['drought', 'heat', 'rainfall', 'cold', 'slope', 'irrigation'] as const).map((f) => (
                      <td
                        key={f}
                        className={`font-mono ${sp.factors[f] < 0.5 ? 'text-danger' : sp.factors[f] < 0.85 ? 'text-warn' : 'text-muted'}`}
                      >
                        {fmt(sp.factors[f], 2)}
                      </td>
                    ))}
                    <td className="font-mono text-muted">{fmt(sp.factors.native_multiplier, 2)}</td>
                    <td className="font-mono text-muted">{fmt(sp.factors.soil_multiplier, 2)}</td>
                    <td className="whitespace-nowrap">
                      {mixIds.has(sp.id) ? (
                        <span className="font-medium text-accent">{t('inMix')}</span>
                      ) : sp.excluded_reason ? (
                        <span className="text-subtle">{tx(`excluded_${sp.excluded_reason}`)}</span>
                      ) : (
                        <span className="text-subtle">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {!s && eng && result.species_matrix.length === 0 && (
        <div className="flex gap-2">
          <button className="btn-ghost h-8 text-xs" onClick={() => exportJson(result)}>
            <FileJson className="size-3.5" aria-hidden /> {t('exportJson')}
          </button>
          <button className="btn-ghost h-8 text-xs" onClick={() => exportCsv(result)}>
            <FileSpreadsheet className="size-3.5" aria-hidden /> {t('exportCsv')}
          </button>
        </div>
      )}

      <p className="text-xs text-subtle">{pick({ tr: result.disclaimer_tr, en: result.disclaimer_en })}</p>
    </div>
  )
}

const SOURCE_ORDER: FieldSourceClass[] = [
  'OPEN_METEO_HISTORICAL',
  'OPEN_METEO_ELEVATION_DEM',
  'PILOT_REPRESENTATIVE',
  'USER_INPUT',
  'MODEL_ASSUMPTION',
]

/** Which source every value came from, plus the integrity report of the daily climate series. */
function DataProvenance({ result, eng }: { result: AnalyzeResponse; eng: boolean }) {
  const { t, tx, fmt } = useI18n()
  const site = result.site
  const fs = site.field_sources ?? {}
  const groups = SOURCE_ORDER.map((cls) => ({ cls, fields: Object.keys(fs).filter((f) => fs[f] === cls) })).filter(
    (g) => g.fields.length > 0,
  )
  const q = site.climate_quality
  if (groups.length === 0 && !q && !site.climate_period) return null
  return (
    <Section title={t('dataProvenance')} description={t('dataProvenanceDesc')}>
      <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-[auto_1fr]">
        {groups.map((g) => (
          <div key={g.cls} className="contents">
            <dt className="text-muted">{tx(`src_class_${g.cls}`)}</dt>
            <dd className="text-fg">{g.fields.map((f) => tx(`fld_${f}`)).join(', ')}</dd>
          </div>
        ))}
        {site.climate_period && (
          <>
            <dt className="text-muted">{t('climatePeriod')}</dt>
            <dd className="text-xs text-fg">
              {result.data_source === 'LIVE_OPEN_METEO' && q
                ? `${q.year} · ${t('climatePeriodLive')}`
                : site.field_sources?.annual_precip_mm === 'PILOT_REPRESENTATIVE'
                  ? t('climatePeriodPilot')
                  : site.climate_period}
            </dd>
          </>
        )}
        {q && (
          <>
            <dt className="text-muted">{t('climateCoverage')}</dt>
            <dd className="text-xs">
              <span className={q.accepted ? 'text-accent' : 'text-danger'}>
                {q.year} · {q.accepted ? t('climateQualityOk') : t('climateQualityRejected')}
              </span>
              {eng && (
                <span className="num ml-2 font-mono text-subtle">
                  {Object.entries(q.coverage)
                    .map(([k, c]) => `${k} ${fmt(c.coverage_pct, 1)}%`)
                    .join(' · ')}
                  {q.rejection_reasons.length > 0 && ` · ${q.rejection_reasons.join(', ')}`}
                </span>
              )}
            </dd>
          </>
        )}
      </dl>
    </Section>
  )
}
