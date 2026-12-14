import type {
  AnalyzeRequest,
  AnalyzeResponse,
  CompareItem,
  CompareResponse,
  Health,
  PresetsResponse,
} from './types'

/** HTTP error returned by the API (the server was reachable). */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

interface ValidationDetail {
  loc?: (string | number)[]
  msg?: string
  input?: unknown
}

/** Turn FastAPI 422 bodies into a short "field: message" list. */
function describeError(status: number, statusText: string, text: string): string {
  if (status === 422) {
    try {
      const body = JSON.parse(text) as { detail?: ValidationDetail[] }
      if (Array.isArray(body.detail) && body.detail.length) {
        return body.detail
          .map((d) => `${(d.loc ?? []).filter((x) => x !== 'body').join('.')}: ${d.msg ?? ''} (${JSON.stringify(d.input)})`)
          .join('; ')
      }
    } catch {
      /* fall through */
    }
  }
  return `${status} ${statusText}: ${text.slice(0, 300)}`
}

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new ApiError(res.status, describeError(res.status, res.statusText, text))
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
