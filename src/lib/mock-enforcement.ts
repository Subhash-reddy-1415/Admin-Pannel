/** DEV ONLY: mock suspensions, bans and appeals. An appeal is decided by someone other than whoever issued the action. */
import { enforcementStore, NOT_HANDLED, userStore, type Appeal, type Ctx, type Sanction } from './mock-users'

const day = 86_400_000
const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString())

export function handleEnforcement(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  const { user, fail } = ctx
  const { sanctions, appeals } = enforcementStore
  let m: RegExpMatchArray | null
  const uOf = (id: string) => userStore.get(id)!
  const inScope = (s: Sanction) => userStore.canSee(user, uOf(s.userId))
  const live = (s: Sanction) => s.status === 'active' && (s.expiresAt === null || s.expiresAt > Date.now()) // suspensions end by themselves
  const appealOf = (s: Sanction) => appeals.find((a) => a.sanctionId === s.id) ?? null
  const findSanction = (id: string) => { const s = sanctions.find((x) => x.id === id); if (!s || !inScope(s)) throw fail(404, 'NOT_FOUND', 'Not found'); return s }
  const lift = (s: Sanction, note: string) => {
    s.status = 'lifted'; s.endedAt = Date.now(); s.endNote = note
    userStore.restore(uOf(s.userId))
    for (const a of appeals.filter((x) => x.sanctionId === s.id && x.status === 'pending')) { a.status = 'overturned'; a.decidedBy = { id: user.id, name: user.name }; a.decidedAt = Date.now(); a.decisionReason = 'The action was lifted' }
  }
  const banNeedsSuperAdmin = (s: Sanction) => { if (s.type === 'ban' && user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Only a SuperAdmin can change a permanent ban') }

  const sanctionItem = (s: Sanction) => {
    const u = uOf(s.userId), a = appealOf(s)
    return {
      id: s.id, user: { id: u.id, name: u.name, tenant: ctx.tenantName(u.tenantId) }, type: s.type, reason: s.reason,
      issued_by: s.issuedBy, issued_by_me: s.issuedBy.id === user.id, started_at: iso(s.startedAt), expires_at: iso(s.expiresAt),
      status: s.status === 'lifted' ? 'lifted' : live(s) ? 'active' : 'expired', ended_at: iso(s.endedAt), end_note: s.endNote,
      appeal: a ? { id: a.id, status: a.status } : null,
    }
  }
  const blocked = (a: Appeal, s: Sanction): string | null =>
    a.status !== 'pending' ? 'This appeal has already been decided'
    : s.issuedBy.id === user.id ? 'You issued this action, so a different reviewer must decide the appeal'
    : s.type === 'ban' && user.role !== 'superadmin' ? 'Only a SuperAdmin can decide an appeal against a permanent ban' : null
  const appealItem = (a: Appeal) => {
    const s = sanctions.find((x) => x.id === a.sanctionId)!, u = uOf(a.userId), why = blocked(a, s)
    return {
      id: a.id, status: a.status, message: a.message, submitted_at: iso(a.submittedAt), decided_by: a.decidedBy, decided_at: iso(a.decidedAt), decision_reason: a.decisionReason,
      user: { id: u.id, name: u.name, tenant: ctx.tenantName(u.tenantId) },
      sanction: { id: s.id, type: s.type, reason: s.reason, issued_by: s.issuedBy, issued_by_me: s.issuedBy.id === user.id, expires_at: iso(s.expiresAt) },
      can_decide: why === null, blocked_reason: why,
    }
  }

  if (method === 'GET' && route === '/sanctions') {
    const view = p.get('view'), type = p.get('type')
    const rows = sanctions.filter((s) => inScope(s) && (view === 'ended' ? !live(s) : live(s)) && (!type || s.type === type)).map(sanctionItem)
    return ctx.page(rows, p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return v === null && k === 'expires_at' ? '9999-12-31' : String(v ?? '') }, 'expires_at') // bans (no end date) sort last
  }
  if (method === 'GET' && route === '/appeals') {
    const decided = p.get('status') === 'decided'
    const rows = appeals.filter((a) => inScope(sanctions.find((s) => s.id === a.sanctionId)!) && (decided ? a.status !== 'pending' : a.status === 'pending')).map(appealItem)
    return ctx.page(rows, p, (r, k) => String((r as unknown as Record<string, unknown>)[k] ?? ''), decided ? '-decided_at' : 'submitted_at')
  }
  if (method === 'POST' && (m = route.match(/^\/sanctions\/([^/]+)\/(lift|extend)$/))) {
    const s = findSanction(m[1]!), what = m[2]
    if (!live(s)) throw fail(409, 'ALREADY_HANDLED', 'Already handled by another reviewer')
    banNeedsSuperAdmin(s); ctx.needReason(b)
    const reason = String(b.reason), target = `user:${s.userId}`
    if (what === 'lift') { lift(s, reason); ctx.log('sanction.lift', target, `${s.id}. ${reason}`) }
    else {
      if (s.type === 'ban') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { days: 'A permanent ban has no end date to extend' })
      const days = Number(b.days), max = userStore.maxDays(user.role)
      if (!Number.isInteger(days) || days < 1) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { days: 'Choose how long' })
      const total = Math.ceil((s.expiresAt! + days * day - s.startedAt) / day)
      if (total > max) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { days: `Your role can suspend for up to ${max} days in total. This would make it ${total}` })
      s.expiresAt! += days * day; uOf(s.userId).suspendedUntil = iso(s.expiresAt)
      ctx.log('sanction.extend', target, `${s.id}, ${days} more days. ${reason}`)
    }
    return sanctionItem(s)
  }
  if (method === 'POST' && (m = route.match(/^\/appeals\/([^/]+)\/decision$/))) {
    const a = appeals.find((x) => x.id === m![1]), s = a && sanctions.find((x) => x.id === a.sanctionId)
    if (!a || !s || !inScope(s)) throw fail(404, 'NOT_FOUND', 'Not found')
    if (a.status !== 'pending') throw fail(409, 'ALREADY_HANDLED', 'Already handled by another reviewer')
    if (s.issuedBy.id === user.id) throw fail(403, 'SAME_REVIEWER', 'An appeal must be decided by a different reviewer than the one who issued the action')
    banNeedsSuperAdmin(s)
    const decision = String(b.decision)
    if (decision !== 'uphold' && decision !== 'overturn') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { decision: 'Choose uphold or overturn' })
    ctx.needReason(b)
    a.status = decision === 'uphold' ? 'upheld' : 'overturned'; a.decidedBy = { id: user.id, name: user.name }; a.decidedAt = Date.now(); a.decisionReason = String(b.reason)
    if (decision === 'overturn') { s.status = 'lifted'; s.endedAt = Date.now(); s.endNote = `Appeal ${a.id} overturned`; userStore.restore(uOf(s.userId)) }
    ctx.log(`appeal.${decision}`, `user:${s.userId}`, `${a.id} against ${s.id}. ${a.decisionReason}`)
    return appealItem(a)
  }
  return NOT_HANDLED
}
