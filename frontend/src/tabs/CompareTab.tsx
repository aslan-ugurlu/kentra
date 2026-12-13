import { useState } from 'react'
import { CartesianGrid, Cell, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { ChartScatter, GitCompare, LoaderCircle, Trash2, TriangleAlert } from 'lucide-react'
import { api } from '../api'
import { Card, VERDICT_STYLE, VerdictBadge } from '../components/ui'
import { formatNumber, useI18n } from '../i18n'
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
  const { t, fmt } = useI18n()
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

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-slate-400">{t('compareHint')}</p>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <Card
          title={`${t('saved')} (${saved.length})`}
          icon={<GitCompare className="size-4" />}
          actions={
            saved.length > 0 && (
              <button
                className="btn-ghost px-2 py-1 text-xs"
                onClick={() => {
                  setSaved([])
                  setSelected([])
                  setRes(null)
                }}
              >
                <Trash2 className="size-3.5" aria-hidden /> {t('clearAll')}
              </button>
            )
          }
        >
          {saved.length === 0 ? (
            <p className="text-sm text-slate-500">{t('noSaved')}</p>
          ) : (
            <ul className="flex max-h-[520px] flex-col gap-2 overflow-y-auto pr-1">
              {saved.map((s) => {
                const on = selected.includes(s.id)
                return (
                  <li key={s.id}>
                    <label
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                        on ? 'border-emerald-400/50 bg-emerald-400/10' : 'border-white/5 bg-white/[0.02] hover:border-white/15'
                      }`}
                    >
                      <input type="checkbox" className="mt-1 accent-emerald-400" checked={on} onChange={() => toggle(s.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <VerdictBadge code={s.result.verdict.code} />
                          <span className="truncate text-sm font-medium text-slate-100">{s.label}</span>
                        </span>
                        <span className="num mt-1 block text-xs text-slate-400">
                          {s.result.summary
                            ? `${fmt(s.result.summary.cost_try)} TL · −${fmt(s.result.summary.cooling_lst_c, 1)} °C · ${fmt(
                                s.result.summary.co2_5y_t,
                                1,
                              )} t · ${fmt(s.result.summary.survival_pct, 0)}% · ${s.result.request.uncertainty_mode}`
                            : s.result.verdict.code}
                        </span>
                      </span>
                      <button
                        type="button"
                        aria-label={t('remove')}
                        className="text-slate-500 hover:text-rose-300"
                        onClick={(e) => {
                          e.preventDefault()
                          setSaved((p) => p.filter((x) => x.id !== s.id))
                          setSelected((p) => p.filter((x) => x !== s.id))
                        }}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
          <button
            className="btn-primary mt-4 w-full"
            disabled={selected.length < 2 || selected.length > 6 || loading}
            onClick={() => void run()}
          >
            {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <GitCompare className="size-4" aria-hidden />}
            {t('compare')} ({selected.length}/6)
          </button>
          {error && (
            <p className="mt-2 flex gap-2 text-xs text-rose-300" role="alert">
              <TriangleAlert className="size-4" aria-hidden /> {error}
            </p>
          )}
        </Card>

        <div className="flex min-w-0 flex-col gap-5">
          <Card title={t('compareTitle')} icon={<ChartScatter className="size-4" />}>
            {res ? (
              <>
                <ResponsiveContainer width="100%" height={340}>
                  <ScatterChart margin={{ top: 10, right: 20, bottom: 20, left: 10 }}>
                    <CartesianGrid stroke="rgb(255 255 255 / 0.06)" />
                    <XAxis
                      type="number"
                      dataKey="x"
                      name={t('cost')}
                      domain={[(min: number) => Math.max(0, min * 0.85), (max: number) => max * 1.1]}
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      stroke="#334155"
                      tickFormatter={(v: number) => `${formatNumber(v / 1e6, 1)}M`}
                      label={{ value: `${t('cost')} →`, position: 'insideBottom', offset: -12, fill: '#94a3b8', fontSize: 11 }}
                    />
                    <YAxis
                      type="number"
                      dataKey="y"
                      name={t('cooling')}
                      domain={[(min: number) => Math.max(0, Math.floor(min - 1)), (max: number) => Math.ceil(max + 1)]}
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      stroke="#334155"
                      label={{ value: `${t('cooling')} ↑`, angle: -90, position: 'insideLeft', fill: '#94a3b8', fontSize: 11 }}
                    />
                    <ZAxis type="number" dataKey="z" range={[80, 600]} name={t('carbon')} />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      content={({ payload }) => {
                        const p = payload?.[0]?.payload as Point | undefined
                        if (!p) return null
                        return (
                          <div className="rounded-lg border border-white/10 bg-ink-900/95 p-2 text-xs">
                            <div className="font-semibold text-slate-100">{p.item.label}</div>
                            <div className="num text-slate-300">
                              {fmt(p.item.cost_try)} TL · −{fmt(p.item.cooling_5y_c, 1)} °C · {fmt(p.item.carbon_5y_t, 1)} t ·{' '}
                              {fmt(p.item.survival_pct, 0)}%
                            </div>
                            <div className={p.item.pareto_optimal ? 'text-emerald-300' : 'text-slate-500'}>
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
                          fill={p.item.pareto_optimal ? '#34d399' : '#64748b'}
                          fillOpacity={p.item.pareto_optimal ? 0.85 : 0.5}
                          stroke={VERDICT_STYLE[p.item.verdict].hex}
                          strokeWidth={2}
                        />
                      ))}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
                <p className="mt-1 text-xs text-slate-500">
                  ● <span className="text-emerald-300">{t('paretoOptimal')}</span> · ● {t('dominated')} · ⌀ = {t('carbon')}
                </p>
              </>
            ) : (
              <p className="py-10 text-center text-sm text-slate-500">{t('compareHint')}</p>
            )}
          </Card>

          {res && (
            <Card>
              <div className="overflow-x-auto">
                <table className="data-table num">
                  <thead>
                    <tr>
                      <th>{t('rank')}</th>
                      <th>Site</th>
                      <th>{t('verdict')}</th>
                      <th>{t('cost')}</th>
                      <th>{t('cooling')}</th>
                      <th>{t('carbon')}</th>
                      <th>{t('survival')} %</th>
                      <th>Pareto</th>
                      {mode === 'engineer' && <th>{t('front')}</th>}
                      {mode === 'engineer' && <th>{t('dominatedBy')}</th>}
                      {mode === 'engineer' && <th>d*</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {res.items.map((i) => (
                      <tr key={i.id} className={i.pareto_optimal ? 'bg-emerald-400/5' : ''}>
                        <td className="font-semibold">{i.rank ?? '—'}</td>
                        <td className="max-w-[220px] truncate text-slate-100">{i.label}</td>
                        <td>
                          <VerdictBadge code={i.verdict} />
                        </td>
                        <td>{fmt(i.cost_try)}</td>
                        <td>{fmt(i.cooling_5y_c, 1)}</td>
                        <td>{fmt(i.carbon_5y_t, 1)}</td>
                        <td>{fmt(i.survival_pct, 0)}</td>
                        <td className={i.pareto_optimal ? 'text-emerald-300' : 'text-slate-500'}>
                          {i.eligible ? (i.pareto_optimal ? `★ ${t('paretoOptimal')}` : t('dominated')) : 'GRAY'}
                        </td>
                        {mode === 'engineer' && <td>{i.pareto_front ?? '—'}</td>}
                        {mode === 'engineer' && (
                          <td className="text-slate-400">{i.dominated_by.map(labelOf).join(', ') || '—'}</td>
                        )}
                        {mode === 'engineer' && <td>{fmt(i.utopia_distance, 3)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {res.notes.length > 0 && <p className="mt-2 text-xs text-slate-500">{res.notes.join(' ')}</p>}
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
