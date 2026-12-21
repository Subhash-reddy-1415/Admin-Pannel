/** DEV ONLY: mock privacy requests. Deletion must be done within 30 days; payment records are kept for 7 years (documentation, confirm with a lawyer). */
import { toCsv } from './csv'
import { NOT_HANDLED, userStore, type Ctx } from './mock-users'

type PType = 'access' | 'correction' | 'deletion' | 'export' | 'consent_withdrawal'
type PStatus = 'received' | 'identity_verified' | 'fulfilled' | 'rejected'
const day = 86_400_000
const minute = 60_000
const DELETE_DAYS = 30
const LABEL: Record<PType, string> = { access: 'Access to my data', correction: 'Correction of my data', deletion: 'Deletion of my account', export: 'Export of my data', consent_withdrawal: 'Withdraw my consent' }
const METHODS = ['registered_phone', 'registered_email', 'id_document']
const PURPOSES = ['Marketing messages', 'Showing my profile to non-members', 'Sharing details with partners']
const CYCLE: PType[] = ['access', 'deletion', 'correction', 'consent_withdrawal', 'export', 'deletion']

interface P {
  id: string; n: number; type: PType; userId: string; receivedAt: number; status: PStatus; channel: string
  identity: { by: string; method: string; at: number } | null
  detail: { field?: string; current?: string; requested?: string; purpose?: string }
  resolvedAt: number | null; outcome: string; events: { at: number; actor: string; text: string }[]
}
const DELETE_AGES = [2, 9, 18, 26, 29, 31, 33] // days: a mix of on time, near and overdue

const requests: P[] = (() => {
  const all = userStore.all()
  let di = 0
  return Array.from({ length: 24 }, (_, n): P => {
    const type = CYCLE[n % 6]!
    const u = all[(n * 11 + 2) % all.length]!
    const ageDays = type === 'deletion' ? DELETE_AGES[di++ % DELETE_AGES.length]! : 1 + ((n * 7) % 20)
    const receivedAt = Date.now() - ageDays * day - n * minute
    const p: P = {
      id: `P-${6000 + n}`, n, type, userId: u.id, receivedAt, status: 'received', channel: n % 2 ? 'In-app form' : 'Email', identity: null, detail: {},
      resolvedAt: null, outcome: '', events: [{ at: receivedAt, actor: 'System', text: `Request received by ${n % 2 ? 'in-app form' : 'email'}` }],
    }
    if (type === 'correction') p.detail = n % 4 === 2 ? { field: 'City', current: u.city, requested: u.city === 'Pune' ? 'Mumbai' : 'Pune' } : { field: 'Name', current: u.name, requested: `${u.name.split(' ')[0]} ${u.name.split(' ')[1] === 'Rao' ? 'Rao S' : 'Rao'}` }
    if (type === 'consent_withdrawal') p.detail = { purpose: PURPOSES[n % PURPOSES.length]! }
    if (n % 5 === 1) { p.status = 'identity_verified'; p.identity = { by: 'Asha Rao', method: METHODS[n % 3]!, at: receivedAt + 90 * minute }; p.events.push({ at: p.identity.at, actor: 'Asha Rao', text: 'Identity verified' }) }
    if (type !== 'deletion' && n % 8 === 7) { p.status = 'fulfilled'; p.identity ??= { by: 'Asha Rao', method: 'registered_email', at: receivedAt + 60 * minute }; p.resolvedAt = receivedAt + 3 * day; p.outcome = 'Completed as requested.'; p.events.push({ at: p.resolvedAt, actor: 'Asha Rao', text: 'Fulfilled' }) }
    else if (n % 11 === 5) { p.status = 'rejected'; p.resolvedAt = receivedAt + 2 * day; p.outcome = 'We could not confirm that you own this account.'; p.events.push({ at: p.resolvedAt, actor: 'Rohit Verma', text: 'Rejected' }) }
    return p
  })
})()

const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString())
const dueAt = (p: P) => (p.type === 'deletion' ? p.receivedAt + DELETE_DAYS * day : null)
const closed = (p: P) => p.status === 'fulfilled' || p.status === 'rejected'

export function handlePrivacy(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  if (!route.startsWith('/privacyrequests')) return NOT_HANDLED
  const { user, fail } = ctx
  if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
  let m: RegExpMatchArray | null
  const find = (id: string) => { const r = requests.find((x) => x.id === id); if (!r) throw fail(404, 'NOT_FOUND', 'Not found'); return r }
  const member = (r: P) => userStore.get(r.userId)!

  const item = (r: P) => ({
    id: r.id, type: r.type, type_label: LABEL[r.type], received_at: iso(r.receivedAt), channel: r.channel, status: r.status,
    member: { id: r.userId, name: member(r).name }, due_at: iso(dueAt(r)), deadline_days: r.type === 'deletion' ? DELETE_DAYS : null, resolved_at: iso(r.resolvedAt),
    identity: r.identity ? { verified_by: r.identity.by, method: r.identity.method, at: iso(r.identity.at) } : null,
  })
  const exportCsv = (r: P) => { // the member's own data, with spreadsheet formulas neutralised
    const u = member(r)
    return toCsv([['Field', 'Value'], ['Member ID', u.id], ['Name', u.name], ['Age', String(u.age)], ['Gender', u.gender], ['City', u.city], ['Phone', `+91 ${u.phone}`], ['Email', u.email], ['Plan', u.plan], ['Verification', u.verification], ['Joined (UTC)', u.joined]])
  }

  if (method === 'GET' && route === '/privacyrequests') {
    const view = p.get('view'), type = p.get('type'), q = (p.get('q') ?? '').toLowerCase()
    const rows = [...requests].sort((x, y) => x.receivedAt - y.receivedAt).filter((r) => {
      if (view === 'closed') return closed(r)
      if (closed(r)) return false
      if (view === 'needs_identity') return r.status === 'received'
      if (view === 'ready') return r.status === 'identity_verified'
      if (view === 'overdue') return dueAt(r) !== null && dueAt(r)! < Date.now()
      return true
    }).map(item).filter((r) => (!type || r.type === type) && (!q || `${r.id} ${r.member.name} ${r.member.id}`.toLowerCase().includes(q)))
    return ctx.page(rows, p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return v === null ? '9999-12-31' : String(v) }, view === 'closed' ? '-resolved_at' : 'due_at') // deletions first by deadline, then the rest oldest first
  }
  if (method === 'GET' && (m = route.match(/^\/privacyrequests\/([^/]+)$/))) {
    const r = find(m[1]!), u = member(r)
    const payments = u.plan === 'premium' ? 1 + (u.n % 3) : 0
    return {
      ...item(r), details: r.detail, outcome: r.outcome,
      member: { id: u.id, name: u.name, status: u.status, plan: u.plan, verification: u.verification },
      retention: r.type === 'deletion' ? { payment_records: payments, keep_years: 7, keep_until: payments ? new Date(Date.now() + 7 * 365 * day).toISOString() : null } : null,
      timeline: r.events.map((e) => ({ at: iso(e.at), actor: e.actor, text: e.text })).sort((x, y) => (x.at! < y.at! ? -1 : 1)),
    }
  }
  if (method === 'PATCH' && (m = route.match(/^\/privacyrequests\/([^/]+)$/))) {
    const r = find(m[1]!), action = String(b.action), target = `privacy:${r.id}`
    if (closed(r)) throw fail(409, 'ALREADY_HANDLED', 'Already handled by another reviewer')
    const ev = (text: string) => r.events.push({ at: Date.now(), actor: user.name, text })
    if (action === 'verify_identity') {
      if (r.status !== 'received') throw fail(409, 'ALREADY_HANDLED', 'Identity was already verified')
      if (!METHODS.includes(String(b.method))) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { method: 'Choose how identity was confirmed' })
      r.identity = { by: user.name, method: String(b.method), at: Date.now() }; r.status = 'identity_verified'
      ev(`Identity verified (${String(b.method).replace('_', ' ')})`); ctx.log('privacy.verify_identity', target, `${b.method}. ${b.reason ?? ''}`)
    } else if (action === 'reject') {
      ctx.needReason(b)
      r.status = 'rejected'; r.resolvedAt = Date.now(); r.outcome = String(b.reason); ev('Rejected'); ctx.log('privacy.reject', target, String(b.reason))
    } else if (action === 'fulfil') {
      if (r.status !== 'identity_verified') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { identity: 'Verify the member’s identity first' })
      ctx.needReason(b)
      if (r.type === 'deletion' || r.type === 'access' || r.type === 'export') ctx.needTotp(b) // erasing or handing over data needs a fresh code
      const u = member(r)
      let result: Record<string, unknown> = {}
      if (r.type === 'deletion') userStore.remove(u) // payment records are kept for 7 years by the backend, not erased
      else if (r.type === 'correction') userStore.setField(u, r.detail.field === 'City' ? 'city' : 'name', r.detail.requested!)
      else if (r.type === 'access' || r.type === 'export') result = { download_url: `data:text/csv;charset=utf-8,${encodeURIComponent(exportCsv(r))}`, expires_at: iso(Date.now() + 10 * minute) }
      r.status = 'fulfilled'; r.resolvedAt = Date.now(); r.outcome = String(b.reason); ev('Fulfilled'); ctx.log('privacy.fulfil', target, `${r.type}. ${b.reason}`)
      return { ...item(r), ...result }
    } else throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { action: 'Unknown action' })
    return item(r)
  }
  return NOT_HANDLED
}
