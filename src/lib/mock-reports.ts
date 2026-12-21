/** DEV ONLY: mock reports queue. Deadlines follow the compliance table in the documentation (confirm with a lawyer). */
import { NOT_HANDLED, userStore, type Actor, type Ctx, type MockUser } from './mock-users'

const SLA_HOURS: Record<string, number> = {
  Nudity: 2, Impersonation: 2, 'Morphed image': 2, // act within 2 hours
  'Government or court order': 3, // remove within 3 hours
  Harassment: 36, 'Inappropriate photo': 36, 'Fake profile': 36, Spam: 36, 'Asking for money': 36, // other content complaints: 36 hours
}
const SEVERITY: Record<string, 'High' | 'Medium' | 'Low'> = {
  Nudity: 'High', Impersonation: 'High', 'Morphed image': 'High', 'Government or court order': 'High',
  Harassment: 'Medium', 'Inappropriate photo': 'Medium', 'Asking for money': 'Medium', 'Fake profile': 'Low', Spam: 'Low',
}
const PHOTO_CATEGORIES = ['Nudity', 'Inappropriate photo', 'Morphed image', 'Impersonation']
const CATEGORIES = Object.keys(SLA_HOURS)
const FLAGGED: Record<string, string[]> = {
  Harassment: ['I will keep messaging until you answer me.', 'Why are you ignoring me? Reply right now.'],
  Spam: ['Join my page for a special offer. Open the link in my bio.'],
  'Asking for money': ['Can you send me some money? It is urgent.'],
  'Fake profile': ['I am a doctor working abroad. Please trust me.'],
  'Government or court order': ['Message named in an official removal order.'],
}
const NOTES: Record<string, string> = {
  Harassment: 'They keep messaging me after I asked them to stop.', Spam: 'This profile only sends promotional links.',
  'Asking for money': 'They asked me for money in the second chat.', 'Fake profile': 'The photos and details look copied from somewhere else.',
  Nudity: 'The photo on this profile is not appropriate.', 'Inappropriate photo': 'The photo made me uncomfortable.',
  'Morphed image': 'This photo looks edited and shows me without my consent.', Impersonation: 'This profile uses my name and photos.',
  'Government or court order': 'Removal order received from an authority.',
}
const SMALL_TALK = ['Hi, how are you?', 'I am good. How was your day?', 'Busy at work. Can we talk on the weekend?', 'Sure, that works for me.', 'Great, I will message you on Saturday.', 'Sounds good.', 'Take care.', 'You too.', 'Good night.']

type Status = 'open' | 'escalated' | 'resolved'
type Resolution = 'dismissed' | 'warned' | 'suspended'
interface R { id: string; n: number; reportedId: string; reporterId: string; category: string; createdAt: number; assignee: { id: string; name: string } | null; status: Status; resolution: Resolution | null; resolvedAt: number | null }

const minute = 60_000
const reports: R[] = Array.from({ length: 40 }, (_, n) => {
  const category = CATEGORIES[(n * 5 + 2) % CATEGORIES.length]!
  const fast = SLA_HOURS[category]! <= 3
  const age = fast ? 15 + ((n * 37) % 300) : 60 + ((n * 113) % 3000) // minutes since filed: a mix of on time, near and overdue
  const all = userStore.all()
  const reported = all[(n * 3 + 1) % all.length]!, reporter = all[(n * 7 + 5) % all.length]!
  const base: R = { id: `R-${5000 + n}`, n, reportedId: reported.id, reporterId: reporter.id === reported.id ? all[(n * 7 + 6) % all.length]!.id : reporter.id, category, createdAt: Date.now() - age * minute, assignee: null, status: 'open', resolution: null, resolvedAt: null }
  if (n % 9 === 0) base.assignee = { id: 'u5', name: 'Divya Reddy' }
  if (n % 11 === 0 && n % 9 !== 0) base.status = 'escalated'
  if (n % 6 === 5) { base.status = 'resolved'; base.resolution = 'dismissed'; base.resolvedAt = base.createdAt + 40 * minute; base.assignee = { id: 'u2', name: 'Kiran Kumar' } }
  return base
})

const dueAt = (r: R) => r.createdAt + SLA_HOURS[r.category]! * 60 * minute
const iso = (t: number) => new Date(t).toISOString()
const reportedUser = (r: R) => userStore.get(r.reportedId)!
const inScope = (a: Actor, r: R) => userStore.canSee(a, reportedUser(r))
const open = (r: R) => r.status !== 'resolved'

export function reportCounts(a: Actor) {
  const mine = reports.filter((r) => open(r) && inScope(a, r))
  return { open: mine.length, breached: mine.filter((r) => dueAt(r) < Date.now()).length }
}

function item(r: R, ctx: Ctx) {
  const u = reportedUser(r), reporter = userStore.get(r.reporterId)!
  return {
    id: r.id, category: r.category, severity: SEVERITY[r.category]!, status: r.status, resolution: r.resolution,
    created_at: iso(r.createdAt), resolved_at: r.resolvedAt ? iso(r.resolvedAt) : null, due_at: iso(dueAt(r)), sla_hours: SLA_HOURS[r.category]!,
    assignee: r.assignee, mine: r.assignee?.id === ctx.user.id,
    reported: { id: u.id, name: u.name }, reporter: { id: reporter.id, name: reporter.name },
  }
}

/** Only the reported message(s) plus nearby context are returned, never the whole chat. */
function excerpt(r: R, u: MockUser, reporter: MockUser) {
  const flagged = r.category in FLAGGED ? FLAGGED[r.category]! : ['[Photo attachment]']
  const lines = [...SMALL_TALK.slice(0, 4), ...flagged, ...SMALL_TALK.slice(4)]
  const first = 4, last = 4 + flagged.length - 1
  return lines.map((text, i) => ({ i, text })).filter(({ i }) => i >= first - 2 && i <= last + 1).map(({ i, text }) => ({
    id: `${r.id}-m${i}`, at: iso(r.createdAt - (lines.length - i) * minute), sender: i % 2 === 0 ? 'reported' as const : 'reporter' as const,
    sender_name: i % 2 === 0 ? u.name : reporter.name, text, flagged: i >= first && i <= last, photo: PHOTO_CATEGORIES.includes(r.category) && i >= first && i <= last,
  }))
}

export function handleReports(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  const { user, fail } = ctx
  let m: RegExpMatchArray | null
  const find = (id: string) => { const r = reports.find((x) => x.id === id); if (!r || !inScope(user, r)) throw fail(404, 'NOT_FOUND', 'Not found'); return r }

  if (method === 'GET' && route === '/reports') {
    const view = p.get('view'), q = (p.get('q') ?? '').toLowerCase()
    const rows = reports.filter((r) => inScope(user, r)).filter((r) => {
      if (view === 'resolved') return r.status === 'resolved'
      if (!open(r)) return false
      if (view === 'mine') return r.assignee?.id === user.id
      if (view === 'unassigned') return !r.assignee
      if (view === 'escalated') return r.status === 'escalated'
      return true
    }).map((r) => item(r, ctx))
      .filter((r) => (!p.get('category') || r.category === p.get('category')) && (!p.get('severity') || r.severity === p.get('severity')) && (!q || `${r.id} ${r.reported.name} ${r.reported.id} ${r.reporter.name}`.toLowerCase().includes(q)))
    return ctx.page(rows, p, (r, k) => String((r as unknown as Record<string, unknown>)[k] ?? ''), 'due_at') // nearest deadline first
  }
  if (method === 'GET' && (m = route.match(/^\/reports\/([^/]+)$/))) {
    const r = find(m[1]!), u = reportedUser(r), reporter = userStore.get(r.reporterId)!
    return {
      ...item(r, ctx), note: NOTES[r.category]!,
      reported: { id: u.id, name: u.name, status: u.status, warnings: u.warnings, verification: u.verification, prior_reports: reports.filter((x) => x.reportedId === u.id && x.id !== r.id).length, tenant: ctx.tenantName(u.tenantId) },
      messages: excerpt(r, u, reporter), photo: PHOTO_CATEGORIES.includes(r.category) ? { user_id: u.id, media_id: 'ph1' } : null,
    }
  }
  if (method === 'POST' && (m = route.match(/^\/reports\/([^/]+)\/actions$/))) {
    const r = find(m[1]!), type = String(b.type), u = reportedUser(r), target = `report:${r.id}`
    if (r.status === 'resolved') throw fail(409, 'ALREADY_HANDLED', 'Already handled by another reviewer')
    if (r.assignee && r.assignee.id !== user.id && user.role !== 'superadmin') throw fail(409, 'ALREADY_ASSIGNED', `Already assigned to ${r.assignee.name}`)
    const resolve = (res: Resolution) => { r.status = 'resolved'; r.resolution = res; r.resolvedAt = Date.now(); if (!r.assignee) r.assignee = { id: user.id, name: user.name } }
    if (type === 'assign') { r.assignee = { id: user.id, name: user.name }; ctx.log('report.assign', target) }
    else {
      ctx.needReason(b)
      const reason = String(b.reason)
      if (type === 'dismiss') { resolve('dismissed'); ctx.log('report.dismiss', target, reason) }
      else if (type === 'warn') { userStore.warn(u); resolve('warned'); ctx.log('report.warn', target, reason); ctx.log('user.warn', `user:${u.id}`, `Report ${r.id}. ${reason}`) }
      else if (type === 'suspend') {
        const days = Number(b.days), max = userStore.maxDays(user.role)
        if (!Number.isInteger(days) || days < 1) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { days: 'Choose how long' })
        if (days > max) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { days: `Your role can suspend for up to ${max} days` })
        if (u.status === 'banned') throw fail(409, 'ALREADY_BANNED', 'This user is already banned')
        userStore.suspend(u, days, { id: user.id, name: user.name }, `Report ${r.id}: ${reason}`); resolve('suspended')
        ctx.log('report.suspend', target, `${days} days. ${reason}`); ctx.log('user.suspend', `user:${u.id}`, `Report ${r.id}, ${days} days. ${reason}`)
      } else if (type === 'escalate') {
        if (user.role === 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed') // nobody above a SuperAdmin
        r.status = 'escalated'; r.assignee = null; ctx.log('report.escalate', target, reason)
      } else throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { type: 'Unknown action' })
    }
    return item(r, ctx)
  }
  return NOT_HANDLED
}
