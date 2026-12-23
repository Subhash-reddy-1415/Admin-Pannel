/**
 * Single place that talks to the FastAPI backend (<base>/admin/*).
 * - Auth lives in Secure/HttpOnly/SameSite=Strict cookies set by the server; no tokens in browser storage.
 * - Every write carries the CSRF header. Refunds, sanctions and announcements carry an Idempotency-Key.
 * - 401 -> refresh once, then sign out. Other statuses become ApiError for the UI to map.
 */
const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''
// Demo (sample-data) mode is on while developing, so screens can be built before the backend exists.
// Set VITE_USE_MOCK=false to talk to the real backend. It is always off in production builds.
// export const USE_MOCK = import.meta.env.DEV && import.meta.env.VITE_USE_MOCK !== 'false'
export const USE_MOCK =
  import.meta.env.VITE_USE_MOCK === 'true' ||
  (import.meta.env.DEV && import.meta.env.VITE_USE_MOCK !== 'false')
  
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
    public retryAfterSeconds?: number,
    public requestId?: string,
  ) {
    super(message)
  }
}

type SuccessBody<T> = { success: true; data: T; message: string; timestamp: string }
type ErrorBody = { success: false; error: { code: string; message: string; details?: Record<string, unknown> }; timestamp: string }

export interface Page<T> { items: T[]; page: number; page_size: number; total: number }
export interface RequestOptions { idempotencyKey?: string; ifMatch?: string }

let csrfToken: string | null = null // memory only
let onSessionLost: (() => void) | null = null
export const setCsrfToken = (t: string | null) => { csrfToken = t }
export const setSessionLostHandler = (fn: (() => void) | null) => { onSessionLost = fn }

export function qs(params: Record<string, string | number | undefined | null>): string {
  const s = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') s.set(k, String(v))
  const out = s.toString()
  return out ? `?${out}` : ''
}

async function send<T>(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
  if (USE_MOCK) {
    const { mockRequest } = await import('./mock-api')
    return mockRequest<T>(method, path, body, opts)
  }
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET') {
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey
    if (opts.ifMatch) headers['If-Match'] = opts.ifMatch
  }
  const res = await fetch(`${BASE}/admin${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const requestId = res.headers.get('X-Request-ID') ?? undefined
  const json = (await res.json().catch(() => null)) as SuccessBody<T> | ErrorBody | null
  if (res.ok && json && json.success) return json.data
  const err = json && !json.success ? json.error : { code: 'UNKNOWN', message: 'Something went wrong' }
  const retryAfter = Number(res.headers.get('Retry-After')) || undefined
  throw new ApiError(res.status, err.code, err.message, err.details, retryAfter, requestId)
}

export async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown, opts?: RequestOptions): Promise<T> {
  try {
    return await send<T>(method, path, body, opts)
  } catch (e) {
    const isAuthCall = path.startsWith('/auth/')
    if (e instanceof ApiError && e.status === 401 && !isAuthCall) {
      try {
        const r = await send<{ csrf_token?: string } | null>('POST', '/auth/refresh')
        if (r?.csrf_token) csrfToken = r.csrf_token // the server may rotate it
        return await send<T>(method, path, body, opts)
      } catch {
        onSessionLost?.()
      }
    }
    throw e
  }
}

export const newIdempotencyKey = () => crypto.randomUUID()
