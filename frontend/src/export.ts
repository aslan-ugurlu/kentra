import type { AnalyzeResponse } from './types'

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const csvCell = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const rows = (header: string[], data: unknown[][]) =>
  [header, ...data].map((r) => r.map(csvCell).join(',')).join('\n')

export function exportJson(res: AnalyzeResponse) {
  download(`kentra_${res.analysis_id}.json`, JSON.stringify(res, null, 2), 'application/json')
}

export function exportCsv(res: AnalyzeResponse) {
  const parts: string[] = []
  parts.push('# KENTRA analysis export — by Nexorion')
  parts.push(`# analysis_id,${res.analysis_id}`)
  parts.push(`# verdict,${res.verdict.code}`)
  parts.push(`# data_source,${res.data_source}`)
  parts.push(`# lat,lon,${res.request.lat},${res.request.lon}`)
  parts.push('# Weather & elevation data by Open-Meteo.com (CC BY 4.0)')
  parts.push('')
  parts.push('[verdict_reasons]')
  parts.push(rows(['code', 'tr', 'en'], res.verdict.reasons.map((r) => [r.code, r.tr, r.en])))
  parts.push('')
  if (res.warnings.length) {
    parts.push('[warnings]')
    parts.push(rows(['code', 'tr', 'en'], res.warnings.map((w) => [w.code, w.tr, w.en])))
    parts.push('')
  }
  const fs = res.site.field_sources ?? {}
  if (Object.keys(fs).length) {
    parts.push('[data_sources]')
    parts.push(
      rows(
        ['field', 'value', 'source_class'],
        Object.entries(fs).map(([f, cls]) => [f, (res.site as unknown as Record<string, unknown>)[f], cls]),
      ),
    )
    if (res.site.climate_period) parts.push(rows(['climate_period'], [[res.site.climate_period]]))
    parts.push('')
  }
  const q = res.site.climate_quality
  if (q) {
    parts.push('[climate_quality]')
    parts.push(rows(['year', 'accepted', 'expected_days', 'missing_dates', 'duplicate_dates', 'rejection_reasons'],
      [[q.year, q.accepted, q.expected_days, q.missing_dates, q.duplicate_dates, q.rejection_reasons.join(' | ')]]))
    parts.push(rows(['variable', 'valid_days', 'missing_days', 'invalid_values', 'coverage_pct'],
      Object.entries(q.coverage).map(([k, c]) => [k, c.valid_days, c.missing_days, c.invalid_values, c.coverage_pct])))
    parts.push('')
  }
  if (res.metrics) {
    parts.push('[metrics]')
    parts.push(rows(['metric', 'value'], Object.entries(res.metrics)))
    parts.push('')
  }
  if (res.timeline.length) {
    parts.push('[timeline]')
    const keys = Object.keys(res.timeline[0] ?? {})
    parts.push(rows(keys, res.timeline.map((p) => keys.map((k) => (p as unknown as Record<string, unknown>)[k]))))
    parts.push('')
  }
  if (res.species_mix.length) {
    parts.push('[species_mix]')
    parts.push(
      rows(
        ['id', 'scientific_name', 'layer', 'share_pct', 'count', 'score', 'survival_pct', 'unit_cost_try'],
        res.species_mix.map((m) => [m.id, m.scientific_name, m.layer, m.share_pct, m.count, m.score, m.survival_pct, m.unit_cost_try]),
      ),
    )
    parts.push('')
  }
  if (res.species_matrix.length) {
    parts.push('[species_matrix]')
    parts.push(
      rows(
        ['id', 'scientific_name', 'layer', 'score_nominal', 'score_conservative', 'survival_nominal_pct', 'survival_conservative_pct',
          'f_drought', 'f_heat', 'f_rainfall', 'f_cold', 'f_slope', 'f_irrigation', 'native_mult', 'soil_mult', 'invasive_mult', 'excluded_reason'],
        res.species_matrix.map((s) => [
          s.id, s.scientific_name, s.layer, s.score_nominal, s.score_conservative, s.survival_nominal_pct, s.survival_conservative_pct,
          s.factors.drought, s.factors.heat, s.factors.rainfall, s.factors.cold, s.factors.slope, s.factors.irrigation,
          s.factors.native_multiplier, s.factors.soil_multiplier, s.factors.invasive_multiplier, s.excluded_reason ?? '',
        ]),
      ),
    )
  }
  download(`kentra_${res.analysis_id}.csv`, '﻿' + parts.join('\n'), 'text/csv;charset=utf-8')
}
