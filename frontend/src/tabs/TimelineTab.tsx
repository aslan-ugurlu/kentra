import {
  Area,
  Bar as RBar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Section } from '../components/ui'
import { formatNumber, useI18n } from '../i18n'
import { useTheme, type ChartPalette } from '../theme'
import type { AnalyzeResponse, ViewMode } from '../types'
import { EmptyState } from './VerdictTab'

function tooltipProps(p: ChartPalette) {
  return {
    contentStyle: {
      background: p.tooltipBg,
      border: `1px solid ${p.tooltipBorder}`,
      borderRadius: 6,
      fontSize: 12,
      boxShadow: 'none',
      color: p.text,
    },
    labelStyle: { color: p.axis, marginBottom: 2 },
    itemStyle: { color: p.text, padding: 0 },
  }
}

function BandChart({
  data,
  nomKey,
  consKey,
  bandKey,
  color,
  unit,
  digits,
  nominalLabel,
  conservativeLabel,
  yearLabel,
}: {
  data: Record<string, number | [number, number]>[]
  nomKey: string
  consKey: string
  bandKey: string
  color: string
  unit: string
  digits: number
  nominalLabel: string
  conservativeLabel: string
  yearLabel: string
}) {
  const { palette } = useTheme()
  const axis = { fill: palette.axis, fontSize: 11 }
  return (
    <>
      <div className="mb-2 flex flex-wrap gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded" style={{ background: color }} /> {nominalLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 border-t border-dashed" style={{ borderColor: color }} /> {conservativeLabel}
        </span>
      </div>
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: -12 }}>
          <CartesianGrid stroke={palette.grid} vertical={false} />
          <XAxis dataKey="year" tick={axis} stroke={palette.grid} tickLine={false} tickFormatter={(y: number) => `${yearLabel} ${y}`} />
          <YAxis tick={axis} stroke="none" tickLine={false} tickFormatter={(v: number) => formatNumber(v, digits)} />
          <Tooltip
            {...tooltipProps(palette)}
            cursor={{ stroke: palette.grid }}
            labelFormatter={(y) => `${yearLabel} ${String(y)}`}
            formatter={(value, name) =>
              Array.isArray(value)
                ? [`${formatNumber(Number(value[0]), digits)} – ${formatNumber(Number(value[1]), digits)} ${unit}`, String(name)]
                : [`${formatNumber(Number(value), digits)} ${unit}`, String(name)]
            }
          />
          <Area dataKey={bandKey} name={`${conservativeLabel} – ${nominalLabel}`} stroke="none" fill={color} fillOpacity={0.12} isAnimationActive={false} />
          <Line dataKey={nomKey} name={nominalLabel} stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 3.5 }} isAnimationActive={false} />
          <Line dataKey={consKey} name={conservativeLabel} stroke={color} strokeDasharray="4 4" strokeWidth={1.25} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </>
  )
}

export default function TimelineTab({
  result,
  mode,
  goSetup,
}: {
  result: AnalyzeResponse | null
  mode: ViewMode
  goSetup: () => void
}) {
  const { t, fmt } = useI18n()
  const { palette } = useTheme()
  if (!result || result.timeline.length === 0) return <EmptyState goSetup={goSetup} />

  const tl = result.timeline
  const zero: [number, number] = [0, 0]
  const data = [
    { year: 0, lstN: 0, lstC: 0, lstBand: zero, co2N: 0, co2C: 0, co2Band: zero, covN: 0, covC: 0, covBand: zero },
    ...tl.map((p) => ({
      year: p.year,
      lstN: p.lst_drop_c_nominal,
      lstC: p.lst_drop_c_conservative,
      lstBand: [p.lst_drop_c_conservative, p.lst_drop_c_nominal] as [number, number],
      co2N: p.co2_cum_t_nominal,
      co2C: p.co2_cum_t_conservative,
      co2Band: [p.co2_cum_t_conservative, p.co2_cum_t_nominal] as [number, number],
      covN: p.canopy_cover_pct_nominal,
      covC: p.canopy_cover_pct_conservative,
      covBand: [p.canopy_cover_pct_conservative, p.canopy_cover_pct_nominal] as [number, number],
    })),
  ]

  const w = result.wrong_species_baseline
  const k = result.kentra_scenario
  const compareRows =
    w && k
      ? [
          { metric: `${t('survival')} (%)`, wrong: w.survival_pct, kentra: k.survival_pct, digits: 0, better: 'high' },
          { metric: t('lstDrop'), wrong: w.lst_drop_c, kentra: k.lst_drop_c, digits: 1, better: 'high' },
          { metric: 't CO₂ (5y)', wrong: w.co2_5y_t, kentra: k.co2_5y_t, digits: 1, better: 'high' },
          { metric: t('waterNeed'), wrong: w.water_m3_per_year, kentra: k.water_m3_per_year, digits: 0, better: 'low' },
        ]
      : []
  const common = { nominalLabel: t('nominal'), conservativeLabel: t('conservative'), yearLabel: t('year') }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.015em] text-fg">{t('timelineTitle')}</h1>
        <p className="mt-1 text-[13px] text-muted">{t('bandNote')}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={t('lstDrop')}>
          <BandChart data={data} nomKey="lstN" consKey="lstC" bandKey="lstBand" color={palette.cooling} unit="°C" digits={1} {...common} />
        </Section>
        <Section title={t('co2Cum')}>
          <BandChart data={data} nomKey="co2N" consKey="co2C" bandKey="co2Band" color={palette.carbon} unit="t" digits={1} {...common} />
        </Section>
      </div>

      {w && k && (
        <Section title={t('wrongVsKentra')} flush>
          <div className="grid gap-px bg-line md:grid-cols-2 xl:grid-cols-4">
            {compareRows.map((row) => (
              <div key={row.metric} className="bg-surface p-4">
                <div className="mb-2 text-xs text-muted">{row.metric}</div>
                <ResponsiveContainer width="100%" height={84}>
                  <BarChart
                    data={[
                      { name: t('wrongSpecies'), value: row.wrong },
                      { name: t('kentraMix'), value: row.kentra },
                    ]}
                    layout="vertical"
                    margin={{ top: 0, right: 44, bottom: 0, left: 0 }}
                    barCategoryGap={8}
                  >
                    <XAxis type="number" hide domain={[0, 'dataMax']} />
                    <YAxis type="category" dataKey="name" width={104} tick={{ fill: palette.axis, fontSize: 11 }} stroke="none" tickLine={false} />
                    <Tooltip {...tooltipProps(palette)} formatter={(v) => formatNumber(Number(v), row.digits)} cursor={{ fill: palette.grid }} />
                    <RBar
                      dataKey="value"
                      radius={[0, 3, 3, 0]}
                      isAnimationActive={false}
                      label={{
                        position: 'right',
                        fill: palette.text,
                        fontSize: 12,
                        formatter: (v: unknown) => formatNumber(Number(v), row.digits),
                      }}
                    >
                      <Cell fill={palette.neutral} />
                      <Cell fill={palette.good} />
                    </RBar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ))}
          </div>
          <p className="num border-t border-line px-4 py-2.5 text-xs text-subtle">
            {t('wrongSpecies')}: {fmt(w.cost_try)} TL · {t('kentraMix')}: {fmt(k.cost_try)} TL
          </p>
        </Section>
      )}

      <Section title={t('canopyCover')}>
        <BandChart data={data} nomKey="covN" consKey="covC" bandKey="covBand" color={palette.canopy} unit="%" digits={0} {...common} />
      </Section>

      {mode === 'engineer' && (
        <Section title={t('timelineTitle')} flush>
          <div className="overflow-x-auto">
            <table className="data-table num">
              <thead>
                <tr>
                  <th>{t('year')}</th>
                  <th>Survival N / C (%)</th>
                  <th>Alive N / C</th>
                  <th>Canopy N / C (%)</th>
                  <th>ΔLST N / C (°C)</th>
                  <th>ΔT air N / C (°C)</th>
                  <th>CO₂ cum N / C (t)</th>
                  <th>{t('energy')} N / C</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {tl.map((p) => (
                  <tr key={p.year}>
                    <td>{p.year}</td>
                    <td>{fmt(p.survival_pct_nominal, 1)} / {fmt(p.survival_pct_conservative, 1)}</td>
                    <td>{fmt(p.alive_saplings_nominal)} / {fmt(p.alive_saplings_conservative)}</td>
                    <td>{fmt(p.canopy_cover_pct_nominal, 1)} / {fmt(p.canopy_cover_pct_conservative, 1)}</td>
                    <td>{fmt(p.lst_drop_c_nominal, 2)} / {fmt(p.lst_drop_c_conservative, 2)}</td>
                    <td>{fmt(p.air_drop_c_nominal, 2)} / {fmt(p.air_drop_c_conservative, 2)}</td>
                    <td>{fmt(p.co2_cum_t_nominal, 2)} / {fmt(p.co2_cum_t_conservative, 2)}</td>
                    <td>{fmt(p.energy_kwh_nominal)} / {fmt(p.energy_kwh_conservative)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </div>
  )
}
