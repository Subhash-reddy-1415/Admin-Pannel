import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Mod = typeof import('./api-client')
const envelope = (data: unknown) => new Response(JSON.stringify({ success: true, data, message: 'ok', timestamp: '2026-12-18T10:00:00Z' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
const failure = (status: number, code: string, extra: Record<string, string> = {}) => new Response(JSON.stringify({ success: false, error: { code, message: code, details: { field: 'bad' } }, timestamp: 'x' }), { status, headers: { 'Content-Type': 'application/json', ...extra } })

let api: Mod
let fetchMock: ReturnType<typeof vi.fn>
beforeEach(async () => {
  vi.resetModules()
  vi.stubEnv('VITE_USE_MOCK', 'false') // exercise the real client, not the demo backend
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test')
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  api = await import('./api-client')
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
const headersOf = (i: number) => (fetchMock.mock.calls[i]![1] as RequestInit).headers as Record<string, string>

describe('the real API client', () => {
  it('calls <base>/admin/<path> with cookies, and unwraps the success envelope', async () => {
    fetchMock.mockResolvedValueOnce(envelope({ items: [1], total: 1 }))
    expect(await api.api('GET', '/users')).toEqual({ items: [1], total: 1 })
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.example.test/admin/users')
    expect((fetchMock.mock.calls[0]![1] as RequestInit).credentials).toBe('include')
  })

  it('sends the CSRF token, Idempotency-Key and If-Match on writes only', async () => {
    api.setCsrfToken('csrf-123')
    fetchMock.mockImplementation(() => Promise.resolve(envelope({}))) // a fresh response each time
    await api.api('GET', '/users')
    await api.api('POST', '/payments/pay_1/refund', { reason: 'x' }, { idempotencyKey: 'idem-1', ifMatch: '4' })
    expect(headersOf(0)['X-CSRF-Token']).toBeUndefined() // reads need none
    expect(headersOf(1)['X-CSRF-Token']).toBe('csrf-123')
    expect(headersOf(1)['Idempotency-Key']).toBe('idem-1')
    expect(headersOf(1)['If-Match']).toBe('4')
    expect(headersOf(1)['Content-Type']).toBe('application/json')
  })

  it('turns an error envelope into an ApiError with code, field details, Retry-After and request ID', async () => {
    fetchMock.mockResolvedValueOnce(failure(429, 'RATE_LIMITED', { 'Retry-After': '900', 'X-Request-ID': 'req-9' }))
    await expect(api.api('POST', '/auth/login', {})).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 900, requestId: 'req-9', details: { field: 'bad' } })
  })

  it('on a 401 it refreshes once and retries, and signs out when the refresh fails', async () => {
    fetchMock.mockResolvedValueOnce(failure(401, 'UNAUTHENTICATED')).mockResolvedValueOnce(envelope({ csrf_token: 'rotated' })).mockResolvedValueOnce(envelope({ ok: true }))
    expect(await api.api('GET', '/reports')).toEqual({ ok: true })
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['https://api.example.test/admin/reports', 'https://api.example.test/admin/auth/refresh', 'https://api.example.test/admin/reports'])
    fetchMock.mockClear()
    const lost = vi.fn(); api.setSessionLostHandler(lost)
    fetchMock.mockResolvedValueOnce(failure(401, 'UNAUTHENTICATED')).mockResolvedValueOnce(failure(401, 'UNAUTHENTICATED'))
    await expect(api.api('GET', '/reports')).rejects.toMatchObject({ status: 401 })
    expect(lost).toHaveBeenCalledOnce() // back to Login, no loop
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('never refreshes for the auth endpoints themselves', async () => {
    fetchMock.mockResolvedValueOnce(failure(401, 'INVALID_CREDENTIALS'))
    await expect(api.api('POST', '/auth/login', {})).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('builds list queries without empty values', () => {
    expect(api.qs({ page: 1, q: '', sort: '-created_at', status: undefined, plan: null })).toBe('?page=1&sort=-created_at')
    expect(api.qs({})).toBe('')
  })
})
