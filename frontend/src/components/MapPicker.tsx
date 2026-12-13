/**
 * Interactive map built directly on Leaflet (BSD-2-Clause).
 * react-leaflet is intentionally not used: its Hippocratic licence is not
 * MIT/BSD/Apache-compatible, which KENTRA's open-source policy requires.
 */
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { District, VerdictCode } from '../types'
import { formatNumber } from '../i18n'
import { verdictHex } from './ui'
import { useTheme } from '../theme'

/** LST (°C) → heat colour ramp (cool teal → amber → red) */
export function lstColor(lst: number): string {
  const stops: [number, string][] = [
    [32, '#2dd4bf'],
    [40, '#a3e635'],
    [44, '#facc15'],
    [47, '#fb923c'],
    [50, '#ef4444'],
  ]
  for (const [limit, color] of stops) if (lst <= limit) return color
  return '#dc2626'
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

export default function MapPicker({
  lat,
  lon,
  areaM2,
  districts,
  uhiScore,
  verdict,
  onPick,
  pointLabel,
}: {
  lat: number
  lon: number
  areaM2: number
  districts: District[]
  uhiScore: number | null
  verdict: VerdictCode | null
  onPick: (lat: number, lon: number) => void
  pointLabel: string
}) {
  const { theme } = useTheme()
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const districtLayer = useRef<L.LayerGroup | null>(null)
  const siteLayer = useRef<L.LayerGroup | null>(null)
  const onPickRef = useRef(onPick)
  onPickRef.current = onPick

  // Create map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      center: [lat, lon],
      zoom: 6,
      minZoom: 5,
      maxBounds: L.latLngBounds([33, 22], [45, 48]),
      zoomControl: true,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)
    map.on('click', (e: L.LeafletMouseEvent) => {
      onPickRef.current(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)))
    })
    districtLayer.current = L.layerGroup().addTo(map)
    siteLayer.current = L.layerGroup().addTo(map)
    mapRef.current = map
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(containerRef.current)
    return () => {
      ro.disconnect()
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Pilot district heat rings
  useEffect(() => {
    const layer = districtLayer.current
    if (!layer) return
    layer.clearLayers()
    for (const d of districts) {
      const color = lstColor(d.lst_summer_c)
      L.circle([d.lat, d.lon], { radius: 2200, color, fillColor: color, fillOpacity: 0.22, weight: 1 })
        .bindTooltip(
          `<strong>${escapeHtml(d.city)} / ${escapeHtml(d.district)}</strong><br/>LST ${formatNumber(
            d.lst_summer_c,
            1,
          )} °C · NDVI ${formatNumber(d.ndvi, 2)}`,
          { direction: 'top' },
        )
        .on('click', (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e)
          onPickRef.current(d.lat, d.lon)
        })
        .addTo(layer)
    }
  }, [districts])

  // Selected site, footprint and heat-intensity ring
  useEffect(() => {
    const layer = siteLayer.current
    const map = mapRef.current
    if (!layer || !map) return
    layer.clearLayers()
    const hex = verdict ? verdictHex(verdict) : theme === 'dark' ? '#e7ece9' : '#15201b'
    if (uhiScore !== null) {
      L.circle([lat, lon], {
        radius: 400 + uhiScore * 12,
        color: '#ea580c',
        fillColor: '#ea580c',
        fillOpacity: 0.08,
        weight: 1,
        dashArray: '4 6',
        interactive: false,
      }).addTo(layer)
    }
    L.circle([lat, lon], {
      radius: Math.max(Math.sqrt(areaM2 / Math.PI), 25),
      color: hex,
      fillColor: hex,
      fillOpacity: 0.35,
      weight: 2,
      interactive: false,
    }).addTo(layer)
    L.circleMarker([lat, lon], { radius: 6, color: theme === 'dark' ? '#0d1211' : '#ffffff', fillColor: hex, fillOpacity: 1, weight: 2 })
      .bindTooltip(escapeHtml(pointLabel), { permanent: true, direction: 'right', offset: [10, 0] })
      .addTo(layer)
  }, [lat, lon, areaM2, uhiScore, verdict, pointLabel, theme])

  // Fly to the selected point when it changes
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const zoom = map.getBounds().contains([lat, lon]) && map.getZoom() >= 9 ? map.getZoom() : 11
    map.flyTo([lat, lon], zoom, { duration: 0.8 })
  }, [lat, lon])

  return <div ref={containerRef} className="h-full min-h-[420px] w-full" role="application" aria-label="Map" />
}
