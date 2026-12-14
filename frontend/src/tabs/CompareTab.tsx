import { useState } from 'react'
import { CartesianGrid, Cell, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { LoaderCircle, Trash2, TriangleAlert } from 'lucide-react'
import { api } from '../api'
import { Section, VerdictBadge, verdictHex } from '../components/ui'
import { formatNumber, useI18n } from '../i18n'
import { useTheme } from '../theme'
import type { CompareItem, CompareResponse, CompareResultItem, SavedAnalysis, ViewMode } from '../types'

function toCompareItem(s: SavedAnalysis): CompareItem {
  const r = s.result
  return {
    id: s.id,
    label: s.label,
    verdict: r.verdict.code,
    cost_try: r.summary?.cost_try ?? null,
    cooling_5y_c: r.summary?.cooling_lst_c ?? null,
    carbon_5y_t: r.summary?.co2_5y_t ?? null,
    survival_pct: r.summary?.survival_pct ?? null,
  }
}

interface Point {
  x: number
  y: number
  z: number
  item: CompareResultItem
}

export default function CompareTab({
  saved,
  setSaved,
  mode,
}: {
  saved: SavedAnalysis[]
  setSaved: (s: SavedAnalysis[] | ((p: SavedAnalysis[]) => SavedAnalysis[])) => void
  mode: ViewMode
}) {
  const { t, tx, fmt } = useI18n()
  const { palette } = useTheme()
  const [selected, setSelected] = useState<string[]>([])
  const [res, setRes] = useState<CompareResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 6 ? prev : [...prev, id]))

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const items = saved.filter((s) => selected.includes(s.id)).map(toCompareItem)
      setRes(await api.compare(items))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  const points: Point[] = (res?.items ?? [])
    .filter((i) => i.eligible && i.cost_try !== null && i.cooling_5y_c !== null)
    .map((i) => ({ x: i.cost_try ?? 0, y: i.cooling_5y_c ?? 0, z: i.carbon_5y_t ?? 0, item: i }))
  const labelOf = (id: string) => res?.items.find((i) => i.id === id)?.label ?? id
  const axis = { fill: palette.axis, fontSize: 11 }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.015em] text-fg">{t('compareTitle')}</h1>
        <p className="mt-1 max-w-3xl text-[13px] text-muted">{t('compareHint')}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <Section
          title={`${t('saved')} · ${saved.length}`}
          flush
          actions={
            saved.length > 0 && (
              <button
                className="text-xs text-muted underline-offset-4 hover:text-fg hover:underline"
                onClick={() => {
                  setSaved([])
                  setSelected([])
                  setRes(null)
                }}
              >
                {t('clearAll')}
              </button>
            )
          }
        >
          {saved.length === 0 ? (
            <p className="p-4 text-[13px] text-muted">{t('noSaved')}</p>
          ) : (
            <ul className="max-h-[520px] divide-y divide-line overflow-y-auto">
              {saved.map((s) => {
                const on = selected.includes(s.id)
                return (
                  <li key={s.id} className={on ? 'bg-accent-soft' : ''}>
                    <label className="flex cursor-pointer items-start gap-3 px-4 py-3">
                      <input type="checkbox" className="mt-0.5 accent-[var(--accent)]" checked={on} onChange={() => toggle(s.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <VerdictBadge code={s.result.verdict.code} />
                          <span className="truncate text-[13px] font-medium text-fg">{s.label}</span>
                        </span>
                        <span className="num mt-1 block font-mono text-[11px] text-subtle">
                          {s.result.summary
                            ? `${fmt(s.result.summary.cost_try)} TL · −${fmt(s.result.summary.cooling_lst_c, 1)}°C · ${fmt(
                                s.result.summary.co2_5y_t,
                                1,
                              )} t · ${fmt(s.result.summary.survival_pct, 0)}% · ${s.result.request.uncertainty_mode}`
                            : s.result.verdict.code}
                        </span>
                      </span>
                      <button
                        type="button"
                        aria-label={t('remove')}
                        className="text-subtle hover:text-danger"
                        onClick={(e) => {
                          e.preventDefault()
                          setSaved((p) => p.filter((x) => x.id !== s.id))
                          setSelected((p) => p.filter((x) => x !== s.id))
                        }}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="border-t border-line p-4">
            <button
              className="btn-primary w-full"
              disabled={selected.length < 2 || selected.length > 6 || loading}
              onClick={() => void run()}
            >
              {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {t('compare')} <span className="num font-mono text-xs opacity-70">{selected.length}/6</span>
            </button>
            {error && (
              <p className="mt-2 flex gap-2 text-xs text-danger" role="alert">
                <TriangleAlert className="size-4" aria-hidden /> {error}
              </p>
            )}
          </div>
        </Section>

        <div className="flex min-w-0 flex-col gap-6">
          <Section title={t('paretoChart')} description={t('paretoChartDesc')}>
            {res && points.length === 0 ? (
              <p className="py-16 text-center text-[13px] text-warn">{t('noEligible')}</p>
            ) : res ? (
              <>
                <ResponsiveContainer width="100%" height={320}>
                  <ScatterChart margin={{ top: 10, right: 16, bottom: 24, left: 4 }}>
                    <CartesianGrid stroke={palette.grid} />
                    <XAxis
                      type="number"
                      dataKey="x"
                      name={t('cost')}
                      domain={[(min: number) => Math.max(0, min * 0.85), (max: number) => max * 1.1]}
                      tick={axis}
                      stroke={palette.grid}
                      tickFormatter={(v: number) => `${formatNumber(v / 1e6, 1)}M`}
                      label={{ value: `${t('cost')} →`, position: 'insideBottom', offset: -14, fill: palette.axis, fontSize: 11 }}
                    />
                    <YAxis
                      type="number"
                      dataKey="y"
                      name={t('cooling')}
                      domain={[(min: number) => Math.max(0, Math.floor(min - 1)), (max: number) => Math.ceil(max + 1)]}
                      tick={axis}
                      stroke={palette.grid}
                      label={{ value: `${t('cooling')} ↑`, angle: -90, position: 'insideLeft', fill: palette.axis, fontSize: 11 }}
                    />
                    <ZAxis type="number" dataKey="z" range={[60, 480]} name={t('carbon')} />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3', stroke: palette.axis }}
                      content={({ payload }) => {
                        const p = payload?.[0]?.payload as Point | undefined
                        if (!p) return null
                        return (
                          <div className="rounded-md border border-line-strong bg-surface p-2.5 text-xs">
                            <div className="font-medium text-fg">{p.item.label}</div>
                            <div className="num mt-0.5 font-mono text-muted">
                              {fmt(p.item.cost_try)} TL · −{fmt(p.item.cooling_5y_c, 1)}°C · {fmt(p.item.carbon_5y_t, 1)} t ·{' '}
                              {fmt(p.item.survival_pct, 0)}%
                            </div>
                            <div className={`mt-1 ${p.item.pareto_optimal ? 'text-accent' : 'text-subtle'}`}>
                              {p.item.pareto_optimal ? t('paretoOptimal') : t('dominated')}
                            </div>
                          </div>
                        )
                      }}
                    />
                    <Scatter data={points} isAnimationActive={false}>
                      {points.map((p) => (
                        <Cell
                          key={p.item.id}
                          fill={p.item.pareto_optimal ? palette.good : palette.neutral}
                          fillOpacity={p.item.pareto_optimal ? 0.75 : 0.45}
                          stroke={verdictHex(p.item.verdict)}
                          strokeWidth={1.5}
                        />
                      ))}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
                <div className="flex flex-wrap gap-4 text-xs text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ background: palette.good }} /> {t('paretoOptimal')}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ background: palette.neutral }} /> {t('dominated')}
                  </span>
                  <span>⌀ {t('carbon')}</span>
                </div>
              </>
            ) : (
              <p className="py-16 text-center text-[13px] text-subtle">{t('compareEmpty')}</p>
            )}
          </Section>

          {res && (
            <Section flush>
              <div className="overflow-x-auto">
                <table className="data-table num">
                  <thead>
                    <tr>
                      <th>{t('rank')}</th>
                      <th>{t('site')}</th>
                      <th>{t('verdict')}</th>
                      <th className="text-right">{t('cost')}</th>
                      <th className="text-right">{t('cooling')}</th>
                      <th className="text-right">{t('carbon')}</th>
                      <th className="text-right">{t('survival')} %</th>
                      <th>Pareto</th>
                      <th>{t('exclusionReason')}</th>
                      {mode === 'engineer' && <th>{t('front')}</th>}
                      {mode === 'engineer' && <th>{t('dominatedBy')}</th>}
                      {mode === 'engineer' && <th className="text-right">d*</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {res.items.map((i) => (
                      <tr key={i.id}>
                        <td className="font-mono text-muted">{i.rank ?? '—'}</td>
                        <td className="max-w-[220px] truncate font-medium text-fg">{i.label}</td>
                        <td>
                          <VerdictBadge code={i.verdict} />
                        </td>
                        <td className="text-right font-mono">{fmt(i.cost_try)}</td>
                        <td className="text-right font-mono">{fmt(i.cooling_5y_c, 1)}</td>
                        <td className="text-right font-mono">{fmt(i.carbon_5y_t, 1)}</td>
                        <td className="text-right font-mono">{fmt(i.survival_pct, 0)}</td>
                        <td className={`whitespace-nowrap ${i.pareto_optimal ? 'font-medium text-accent' : 'text-subtle'}`}>
                          {i.eligible ? (i.pareto_optimal ? t('paretoOptimal') : t('dominated')) : t('notRanked')}
                          {i.eligible && i.conditional && <span className="ml-1 text-warn">· {t('conditionalCandidate')}</span>}
                        </td>
                        <td className="text-muted">
                          {i.exclusion_reason ? tx(`excl_${i.exclusion_reason}`) : '—'}
                          {i.exclusion_reason && i.exclusion_fields?.length > 0 && (
                            <span className="ml-1 font-mono text-[10.5px] text-subtle">({i.exclusion_fields.join(', ')})</span>
                          )}
                        </td>
                        {mode === 'engineer' && <td className="font-mono">{i.pareto_front ?? '—'}</td>}
                        {mode === 'engineer' && <td className="text-muted">{i.dominated_by.map(labelOf).join(', ') || '—'}</td>}
                        {mode === 'engineer' && <td className="text-right font-mono">{fmt(i.utopia_distance, 3)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col gap-1 border-t border-line px-4 py-2.5 text-xs text-subtle">
                {res.eligible_count === 0 && <p className="text-warn">{t('noEligible')}</p>}
                <p>{t('rankingPolicy')}</p>
                {mode === 'engineer' && res.notes.length > 0 && <p className="font-mono text-[10.5px]">{res.notes.join(' ')}</p>}
              </div>
            </Section>
          )}
        </div>
      </div>
    </div>
  )
}
