/** DEV ONLY (VITE_USE_MOCK=true). Lets the panel run without the backend. Never enable in production. */
import { ApiError, type Page } from './api-client'
import { toCsv } from './csv'
import { DEMO_PASSWORD, DEMO_TOTP } from './demo'
import { DEFAULT_ROLE_PERMISSIONS, type Role } from './permissions'
import { handleEnforcement } from './mock-enforcement'
import { handleGuardians } from './mock-guardians'
import { grievanceCounts, handleGrievances } from './mock-grievances'
import { handleAccount } from './mock-account'
import { handleAnnouncements } from './mock-announcements'
import { handleBilling } from './mock-billing'
import { handlePayments, paymentsForUser } from './mock-payments'
import { handleMasterData } from './mock-masterdata'
import { handleModeration } from './mock-moderation'
import { handleSettings } from './mock-settings'
import { handlePrivacy } from './mock-privacy'
import { handleReports, reportCounts } from './mock-reports'
import { handleTenants, tenantStore } from './mock-tenants'
import { handleUsers, NOT_HANDLED, queueCount, type Ctx } from './mock-users'

type Status = 'active' | 'invited' | 'disabled'
interface Staff { id: string; name: string; email: string; role: Role; tenantId: string | null; status: Status; lastLogin: string | null; twoFa: boolean; version: number; password: string | null }
interface Audit { id: string; at: string; actorId: string; actorName: string; action: string; target: string; reason: string; ip: string; tenantId: string | null }

const tenant = (id: string | null) => tenantStore.byId(id)
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms))
const rid = () => Math.random().toString(36).slice(2, 10)

const mk = (id: string, name: string, email: string, role: Role, tenantId: string | null, status: Status, lastMin: number | null): Staff => ({
  id, name, email, role, tenantId, status, lastLogin: lastMin === null ? null : ago(lastMin), twoFa: status !== 'invited', version: 1, password: status === 'invited' ? null : DEMO_PASSWORD,
})
const staff: Staff[] = [
  mk('u1', 'Asha Rao', 'superadmin@example.com', 'superadmin', null, 'active', 35),
  mk('u2', 'Kiran Kumar', 'moderator@example.com', 'moderator', null, 'active', 12),
  mk('u3', 'Meera Nair', 'tenant@example.com', 'tenant_moderator', 't1', 'active', 90),
  mk('u4', 'Rohit Verma', 'rohit.verma@example.com', 'superadmin', null, 'active', 2000),
  mk('u5', 'Divya Reddy', 'divya.reddy@example.com', 'moderator', null, 'active', 300),
  mk('u6', 'Imran Shaikh', 'imran.shaikh@example.com', 'tenant_moderator', 't2', 'active', 4000),
  mk('u7', 'Lakshmi Prasad', 'lakshmi.p@example.com', 'moderator', null, 'disabled', 20000),
  mk('u8', 'Naveen Babu', 'naveen.babu@example.com', 'tenant_moderator', 't1', 'invited', null),
]
const invites = new Map<string, string>([['demo-invite', 'u8']]) // token -> staff id
const enrolments = new Map<string, string>() // enrolment token -> staff id
const resets = new Map<string, string>()

const audit: Audit[] = []
let seq = 0
function log(actor: Staff, action: string, target: string, reason = '', at = new Date().toISOString()) {
  audit.push({ id: `a${++seq}`, at, actorId: actor.id, actorName: actor.name, action, target, reason, ip: '203.0.113.24', tenantId: actor.tenantId })
}
;(() => {
  const acts: [string, string, string][] = [
    ['verification.approve', 'user:U-', ''], ['verification.reject', 'user:U-', 'Photo does not match ID'],
    ['report.dismiss', 'report:R-', 'No violation found'], ['user.suspend', 'user:U-', 'Abusive messages'],
    ['user.reveal', 'user:U-', 'Identity check for a grievance'], ['moderation.approve', 'photo:P-', ''], ['auth.login', 'session', ''],
  ]
  const who = ['u2', 'u3', 'u5', 'u1', 'u6']
  for (let i = 59; i >= 0; i--) {
    const a = staff.find((s) => s.id === who[i % 5])!
    const [action, prefix, reason] = acts[i % 7]!
    log(a, action, prefix === 'session' ? 'session' : `${prefix}${10400 + i * 7}`, reason, ago(20 + i * 53))
  }
})()

let sessionId: string | null = null // in memory only: a page refresh signs out in mock mode
let failures = 0

const pub = (s: Staff) => ({ id: s.id, name: s.name, email: s.email, role: s.role, tenant: tenant(s.tenantId), status: s.status, last_login: s.lastLogin, two_fa: s.twoFa, version: s.version })
const profile = (s: Staff) => ({ id: s.id, name: s.name, email: s.email, role: s.role, tenant: tenant(s.tenantId), permissions: DEFAULT_ROLE_PERMISSIONS[s.role] })
const fail = (status: number, code: string, message: string, details?: Record<string, unknown>) => new ApiError(status, code, message, details)

function me(): Staff {
  const s = staff.find((x) => x.id === sessionId)
  if (!s || s.status !== 'active') { sessionId = null; throw fail(401, 'UNAUTHENTICATED', 'Not signed in') } // disabling ends sessions at once
  return s
}
function needSuperAdmin(s: Staff) { if (s.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed') }
function needReason(b: Record<string, unknown>) { if (String(b.reason ?? '').trim().length < 5) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { reason: 'Enter a reason (at least 5 characters)' }) }
function needTotp(b: Record<string, unknown>) { if (b.totp !== DEMO_TOTP) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { totp: 'That code is not correct' }) }
function needPassword(p: unknown) { if (String(p ?? '').length < 12) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { password: 'Use at least 12 characters' }) }
const activeSuperAdmins = () => staff.filter((s) => s.role === 'superadmin' && s.status === 'active').length

function page<T>(rows: T[], p: URLSearchParams, get: (r: T, k: string) => string | number, defaultSort: string): Page<T> {
  const sort = p.get('sort') || defaultSort
  const key = sort.replace(/^-/, ''), dir = sort.startsWith('-') ? -1 : 1
  const sorted = [...rows].sort((a, b) => { const x = get(a, key), y = get(b, key); return (x < y ? -1 : x > y ? 1 : 0) * dir })
  const n = Math.max(1, Number(p.get('page')) || 1), size = Math.min(100, Number(p.get('page_size')) || 25)
  return { items: sorted.slice((n - 1) * size, n * size), page: n, page_size: size, total: sorted.length }
}

function auditFor(s: Staff, p: URLSearchParams): Audit[] {
  let rows = s.role === 'superadmin' ? audit : s.role === 'moderator' ? audit.filter((a) => a.actorId === s.id) : audit.filter((a) => a.tenantId === s.tenantId)
  const q = (p.get('q') ?? '').toLowerCase(), action = p.get('action'), from = p.get('from'), to = p.get('to')
  if (q) rows = rows.filter((a) => `${a.actorName} ${a.action} ${a.target} ${a.reason}`.toLowerCase().includes(q))
  if (action) rows = rows.filter((a) => a.action === action)
  if (from) rows = rows.filter((a) => a.at.slice(0, 10) >= from)
  if (to) rows = rows.filter((a) => a.at.slice(0, 10) <= to)
  return rows
}

export async function mockRequest<T>(method: string, path: string, body?: unknown, opts?: { ifMatch?: string; idempotencyKey?: string }): Promise<T> {
  await wait()
  const url = new URL(path, 'http://mock'), p = url.searchParams, route = url.pathname
  const b = (body ?? {}) as Record<string, unknown>
  const out = (v: unknown) => v as T
  let m: RegExpMatchArray | null

  // ---- Auth (no session needed) ----
  if (method === 'POST' && route === '/auth/login') {
    if (failures >= 5) throw new ApiError(429, 'RATE_LIMITED', 'Too many attempts', undefined, 900)
    const s = staff.find((x) => x.email === b.email && x.status === 'active')
    if (!s || s.password !== b.password) { failures++; throw fail(401, 'INVALID_CREDENTIALS', 'Invalid credentials') }
    return out({ mfa_required: true, mfa_token: `mock:${s.email}` })
  }
  if (method === 'POST' && route === '/auth/mfa/verify') {
    if (failures >= 5) throw new ApiError(429, 'RATE_LIMITED', 'Too many attempts', undefined, 900)
    const s = staff.find((x) => `mock:${x.email}` === b.mfa_token && x.status === 'active')
    if (!s || b.code !== DEMO_TOTP) { failures++; throw fail(401, 'INVALID_CREDENTIALS', 'Invalid credentials') }
    failures = 0; sessionId = s.id; s.lastLogin = new Date().toISOString(); log(s, 'auth.login', 'session')
    return out(profile(s))
  }
  if (method === 'GET' && route === '/me') return out(profile(me()))
  if (method === 'POST' && route === '/auth/refresh') { me(); return out({}) }
  if (method === 'POST' && route === '/auth/logout') { sessionId = null; return out({}) }

  if ((m = route.match(/^\/auth\/invite\/([^/]+)$/)) && method === 'GET') {
    const s = staff.find((x) => x.id === invites.get(m![1]!))
    if (!s) throw fail(404, 'NOT_FOUND', 'This invitation link is not valid')
    return out({ name: s.name, email: s.email, role: s.role, tenant: tenant(s.tenantId) })
  }
  if (method === 'POST' && route === '/auth/invite/accept') {
    const s = staff.find((x) => x.id === invites.get(String(b.token)))
    if (!s) throw fail(404, 'NOT_FOUND', 'This invitation link is not valid')
    needPassword(b.password)
    s.password = String(b.password); invites.delete(String(b.token)) // single use
    const token = `enrol-${rid()}`; enrolments.set(token, s.id)
    const secret = 'JBSWY3DPEHPK3PXP'
    return out({ enrolment_token: token, secret, otpauth_uri: `otpauth://totp/Matrimony%20Admin:${encodeURIComponent(s.email)}?secret=${secret}&issuer=Matrimony%20Admin` })
  }
  if (method === 'POST' && route === '/auth/mfa/enrol') {
    const s = staff.find((x) => x.id === enrolments.get(String(b.enrolment_token)))
    if (!s) throw fail(404, 'NOT_FOUND', 'This setup session has ended. Open your invitation link again')
    if (b.code !== DEMO_TOTP) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { code: 'That code is not correct' })
    s.status = 'active'; s.twoFa = true; enrolments.delete(String(b.enrolment_token)); log(s, 'staff.accept_invite', `staff:${s.id}`)
    return out({ recovery_codes: Array.from({ length: 8 }, () => `${rid().slice(0, 5)}-${rid().slice(0, 5)}`) })
  }
  if (method === 'POST' && route === '/auth/password/forgot') {
    const s = staff.find((x) => x.email === b.email && x.status === 'active')
    if (!s) return out({}) // same response either way, so accounts cannot be discovered
    const t = `reset-${rid()}`; resets.set(t, s.id)
    return out({ dev_reset_link: `${location.origin}/reset-password/${t}` })
  }
  if (method === 'POST' && route === '/auth/password/reset') {
    const s = staff.find((x) => x.id === resets.get(String(b.token)))
    if (!s) throw fail(404, 'NOT_FOUND', 'This reset link is not valid or has expired')
    needPassword(b.password)
    s.password = String(b.password); resets.delete(String(b.token)) // two-factor stays as it was
    return out({})
  }

  // ---- Everything below needs a signed-in admin ----
  const user = me()

  const ctx: Ctx = {
    staff: { list: () => staff.map((x) => ({ id: x.id, name: x.name, email: x.email, role: x.role, tenantId: x.tenantId, status: x.status })), assign: (id, tenantId) => { const x = staff.find((q) => q.id === id)!; x.role = 'tenant_moderator'; x.tenantId = tenantId; x.version++ } },
    account: { checkPassword: (pw) => user.password === pw, setPassword: (pw) => { user.password = pw } },
    ifMatch: opts?.ifMatch, idempotencyKey: opts?.idempotencyKey, paymentsFor: paymentsForUser,
    user: { id: user.id, name: user.name, role: user.role, tenantId: user.tenantId }, fail, needReason, needTotp, page, tenantName: tenant,
    log: (action, target, reason = '') => log(user, action, target, reason),
    history: (target) => audit.filter((a) => a.target === target).sort((x, y) => (x.at < y.at ? 1 : -1)).map((a) => ({ id: a.id, at: a.at, actor: a.actorName, action: a.action, reason: a.reason })),
  }
  for (const handler of [handleUsers, handleReports, handleModeration, handleEnforcement, handleGrievances, handlePrivacy, handleBilling, handlePayments, handleGuardians, handleAnnouncements, handleMasterData, handleSettings, handleAccount, handleTenants]) {
    const handled = handler(method, route, p, b, ctx)
    if (handled !== NOT_HANDLED) return out(handled)
  }

  if (method === 'GET' && route === '/analytics/summary') {
    const days = Number(p.get('range')) || 30
    const k = user.role === 'superadmin' ? 1 : user.role === 'moderator' ? 0.8 : 0.25 // numbers are scoped to role and tenant
    const n = (base: number) => Math.round(base * k * (days / 30))
    return out({ signups: n(1240), active_users: n(8650), pending_verifications: queueCount({ id: user.id, name: user.name, role: user.role, tenantId: user.tenantId }), open_reports: reportCounts(ctx.user).open, sla_breaches: reportCounts(ctx.user).breached + grievanceCounts(ctx.user).breached, matches: n(410), ...(user.role === 'superadmin' ? { revenue: n(412000) } : {}) })
  }
  if (method === 'GET' && route === '/analytics/trends') {
    const days = Number(p.get('range')) || 30
    const k = user.role === 'superadmin' ? 1 : user.role === 'moderator' ? 0.8 : 0.25
    const items = Array.from({ length: days }, (_, i) => {
      const d = new Date(Date.now() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10)
      return { date: d, signups: Math.round((30 + ((i * 7) % 17)) * k), matches: Math.round((8 + ((i * 5) % 9)) * k) }
    })
    return out({ items })
  }

  if (method === 'GET' && route === '/staff') {
    needSuperAdmin(user)
    const q = (p.get('q') ?? '').toLowerCase()
    const rows = staff.filter((s) => (!q || `${s.name} ${s.email}`.toLowerCase().includes(q)) && (!p.get('role') || s.role === p.get('role')) && (!p.get('status') || s.status === p.get('status')))
    return out(page(rows.map(pub), p, (r, k) => String((r as Record<string, unknown>)[k] ?? '').toLowerCase(), 'name'))
  }
  if (method === 'POST' && route === '/staff/invite') {
    needSuperAdmin(user)
    const errs: Record<string, string> = {}
    const email = String(b.email ?? '').trim().toLowerCase()
    if (staff.some((s) => s.email === email)) errs.email = 'A staff member with this email already exists'
    if (b.role === 'tenant_moderator' && !tenantStore.isActive(String(b.tenant_id ?? ''))) errs.tenant_id = 'Choose an active tenant'
    if (Object.keys(errs).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', errs)
    const s = mk(`u${staff.length + 1}`, String(b.name), email, b.role as Role, b.role === 'tenant_moderator' ? String(b.tenant_id) : null, 'invited', null)
    staff.push(s)
    const token = `inv-${rid()}`; invites.set(token, s.id)
    log(user, 'staff.invite', `staff:${s.id}`, `Invited as ${b.role}`)
    return out({ id: s.id, invite_expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(), dev_invite_link: `${location.origin}/invite/${token}` })
  }
  if ((m = route.match(/^\/staff\/([^/]+)(?:\/(disable|enable|reset-2fa))?$/)) && (method === 'PATCH' || method === 'POST')) {
    needSuperAdmin(user)
    const target = staff.find((s) => s.id === m![1]); const sub = m[2]
    if (!target) throw fail(404, 'NOT_FOUND', 'Not found')
    needReason(b)
    if (!sub && method === 'PATCH') { // change role
      needTotp(b)
      if (target.id === user.id) throw fail(422, 'SELF_CHANGE', 'You cannot change your own role')
      if (target.role === 'superadmin' && target.status === 'active' && b.role !== 'superadmin' && activeSuperAdmins() <= 1) throw fail(409, 'LAST_SUPERADMIN', 'Keep at least one active SuperAdmin')
      if (b.role === 'tenant_moderator' && !tenantStore.isActive(String(b.tenant_id ?? ''))) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { tenant_id: 'Choose an active tenant' })
      const before = target.role
      target.role = b.role as Role; target.tenantId = b.role === 'tenant_moderator' ? String(b.tenant_id) : null; target.version++
      log(user, 'staff.change_role', `staff:${target.id}`, `${before} to ${target.role}. ${b.reason}`)
    } else if (sub === 'disable') {
      if (target.id === user.id) throw fail(422, 'SELF_CHANGE', 'You cannot disable your own account')
      if (target.role === 'superadmin' && target.status === 'active' && activeSuperAdmins() <= 1) throw fail(409, 'LAST_SUPERADMIN', 'Keep at least one active SuperAdmin')
      target.status = 'disabled'; target.version++
      log(user, 'staff.disable', `staff:${target.id}`, String(b.reason))
    } else if (sub === 'enable') {
      target.status = target.password ? 'active' : 'invited'; target.version++
      log(user, 'staff.enable', `staff:${target.id}`, String(b.reason))
    } else if (sub === 'reset-2fa') {
      needTotp(b)
      target.twoFa = false; target.version++
      log(user, 'staff.reset_2fa', `staff:${target.id}`, String(b.reason))
    } else throw fail(404, 'NOT_FOUND', 'Not found')
    return out(pub(target))
  }

  if (method === 'GET' && route === '/audit-logs') {
    const rows = auditFor(user, p).map((a) => ({ id: a.id, at: a.at, actor: a.actorName, action: a.action, target: a.target, reason: a.reason, ip: a.ip }))
    return out(page(rows, p, (r, k) => String((r as Record<string, unknown>)[k] ?? ''), '-at'))
  }
  if (method === 'POST' && route === '/exports') {
    if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
    needReason(b); needTotp(b)
    const f = (b.filters ?? {}) as Record<string, string>
    const filterParams = new URLSearchParams(Object.entries(f).filter(([, v]) => v))
    const rows = auditFor(user, filterParams)
    const csv = toCsv([['Time (UTC)', 'Actor', 'Action', 'Target', 'Reason', 'IP'], ...rows.map((a) => [a.at, a.actorName, a.action, a.target, a.reason, a.ip])])
    log(user, 'export.audit_logs', `${rows.length} rows`, String(b.reason))
    return out({ download_url: `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`, expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), rows: rows.length })
  }

  throw fail(404, 'NOT_FOUND', 'Not found')
}
