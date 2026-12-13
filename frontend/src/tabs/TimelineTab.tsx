import {
  Area,
  Bar as RBar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartColumn, Scale, ThermometerSun } from 'lucide-react'
import { Card } from '../components/ui'
import { formatNumber, useI18n } from '../i18n'
import type { AnalyzeResponse, ViewMode } from '../types'
import { EmptyState } from './VerdictTab'

const AXIS = { stroke: '#64748b', fontSize: 11 }
const GRID = <CartesianGrid stroke="rgb(255 255 255 / 0.06)" vertical={false} />
const TOOLTIP_STYLE = {
  contentStyle: {
    background: 'rgb(6 26 20 / 0.95)',
    border: '1px solid rgb(255 255 255 / 0.1)',
    borderRadius: 10,
    fontSize: 12,
  },
  labelStyle: { color: '#cbd5e1' },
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
  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={data} margin={{ top: 10, right: 12, bottom: 0, left: -8 }}>
        {GRID}
        <XAxis dataKey="year" tick={AXIS} stroke="#334155" tickFormatter={(y: number) => `${yearLabel} ${y}`} />
        <YAxis tick={AXIS} stroke="#334155" tickFormatter={(v: number) => formatNumber(v, digits)} />
        <Tooltip
          {...TOOLTIP_STYLE}
          labelFormatter={(y) => `${yearLabel} ${String(y)}`}
          formatter={(value, name) =>
            Array.isArray(value)
              ? [`${formatNumber(Number(value[0]), digits)} – ${formatNumber(Number(value[1]), digits)} ${unit}`, String(name)]
              : [`${formatNumber(Number(value), digits)} ${unit}`, String(name)]
          }
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Area
          dataKey={bandKey}
          name={`${conservativeLabel} ↔ ${nominalLabel}`}
          stroke="none"
          fill={color}
          fillOpacity={0.18}
          legendType="none"
          isAnimationActive={false}
        />
        <Line dataKey={nomKey} name={nominalLabel} stroke={color} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
        <Line
          dataKey={consKey}
          name={conservativeLabel}
          stroke={color}
          strokeDasharray="5 4"
          strokeWidth={1.5}
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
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
  if (!result || result.timeline.length === 0) return <EmptyState goSetup={goSetup} />

  const tl = result.timeline
  const data = [
    { year: 0, lstN: 0, lstC: 0, lstBand: [0, 0] as [number, number], co2N: 0, co2C: 0, co2Band: [0, 0] as [number, number], covN: 0, covC: 0, covBand: [0, 0] as [number, number] },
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
          { metric: `${t('survival')} (%)`, wrong: w.survival_pct, kentra: k.survival_pct, digits: 0 },
          { metric: `${t('lstDrop')}`, wrong: w.lst_drop_c, kentra: k.lst_drop_c, digits: 1 },
          { metric: 't CO₂ (5y)', wrong: w.co2_5y_t, kentra: k.co2_5y_t, digits: 1 },
          { metric: t('waterNeed'), wrong: w.water_m3_per_year, kentra: k.water_m3_per_year, digits: 0 },
        ]
      : []
  const common = { nominalLabel: t('nominal'), conservativeLabel: t('conservative'), yearLabel: t('year') }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-slate-400">{t('bandNote')}</p>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={t('lstDrop')} icon={<ThermometerSun className="size-4" />}>
          <BandChart data={data} nomKey="lstN" consKey="lstC" bandKey="lstBand" color="#38bdf8" unit="°C" digits={1} {...common} />
        </Card>
        <Card title={t('co2Cum')} icon={<ChartColumn className="size-4" />}>
          <BandChart data={data} nomKey="co2N" consKey="co2C" bandKey="co2Band" color="#34d399" unit="t" digits={1} {...common} />
        </Card>
      </div>

      {w && k && (
        <Card title={t('wrongVsKentra')} icon={<Scale className="size-4" />}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {compareRows.map((row) => (
              <div key={row.metric} className="rounded-xl border border-white/10 bg-ink-900/60 p-3">
                <div className="mb-2 text-xs font-medium text-slate-400">{row.metric}</div>
                <ResponsiveContainer width="100%" height={120}>
                  <BarChart
                    data={[
                      { name: t('wrongSpecies'), value: row.wrong },
                      { name: t('kentraMix'), value: row.kentra },
                    ]}
                    layout="vertical"
                    margin={{ top: 0, right: 40, bottom: 0, left: 0 }}
                  >
                    <XAxis type="number" hide domain={[0, 'dataMax']} />
                    <YAxis type="category" dataKey="name" width={110} tick={{ ...AXIS, fill: '#cbd5e1' }} stroke="none" />
                    <Tooltip {...TOOLTIP_STYLE} formatter={(v) => formatNumber(Number(v), row.digits)} cursor={{ fill: 'rgb(255 255 255 / 0.04)' }} />
                    <RBar
                      dataKey="value"
                      radius={[0, 6, 6, 0]}
                      isAnimationActive={false}
                      label={{
                        position: 'right',
                        fill: '#e2e8f0',
                        fontSize: 12,
                        formatter: (v: unknown) => formatNumber(Number(v), row.digits),
                      }}
                    >
                      <Cell fill="#f43f5e" />
                      <Cell fill="#34d399" />
                    </RBar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {t('wrongSpecies')}: {fmt(w.cost_try)} TL · {t('kentraMix')}: {fmt(k.cost_try)} TL
          </p>
        </Card>
      )}

      <Card title={t('canopyCover')} icon={<ChartColumn className="size-4" />}>
        <BandChart data={data} nomKey="covN" consKey="covC" bandKey="covBand" color="#a3e635" unit="%" digits={0} {...common} />
      </Card>

      {mode === 'engineer' && (
        <Card title={t('timelineTitle')}>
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
              <tbody>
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
        </Card>
      )}
    </div>
  )
}
