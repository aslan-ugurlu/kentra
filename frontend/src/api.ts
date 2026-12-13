import type {
  AnalyzeRequest,
  AnalyzeResponse,
  CompareItem,
  CompareResponse,
  Health,
  PresetsResponse,
} from './types'

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`${res.status} ${res.statusText}: ${text.slice(0, 300)}`)
  }
  return (await res.json()) as T
}

export const api = {
  health: () => request<Health>('/api/health'),
  presets: () => request<PresetsResponse>('/api/presets'),
  analyze: (body: AnalyzeRequest) =>
    request<AnalyzeResponse>('/api/analyze', { method: 'POST', body: JSON.stringify(body) }),
  compare: (items: CompareItem[]) =>
    request<CompareResponse>('/api/compare', { method: 'POST', body: JSON.stringify({ items }) }),
}
