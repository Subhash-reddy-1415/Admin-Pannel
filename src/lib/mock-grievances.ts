/** DEV ONLY: mock grievance tickets. Deadlines follow the compliance table in the documentation (confirm with a lawyer). */
import { maskEmail } from './masking'
import { NOT_HANDLED, userStore, type Actor, type Ctx } from './mock-users'

type Category = 'nudity_impersonation' | 'legal_order' | 'content_removal' | 'general'
const hour = 3_600_000
const minute = 60_000
const ACK_HOURS = 24 // every grievance must be acknowledged within 24 hours
const META: Record<Category, { label: string; resolveHours: number; rule: string }> = {
  nudity_impersonation: { label: 'Nudity, impersonation or morphed image', resolveHours: 2, rule: 'Act within 2 hours' },
  legal_order: { label: 'Court or government order', resolveHours: 3, rule: 'Remove the content within 3 hours' },
  content_removal: { label: 'Content removal request', resolveHours: 36, rule: 'Resolve within 36 hours' },
  general: { label: 'General grievance', resolveHours: 7 * 24, rule: 'Resolve within 7 days' },
}
const OUTCOMES = ['content_removed', 'no_action', 'information_provided']
const ASSIGNEES = [{ id: 'u1', name: 'Asha Rao', role: 'SuperAdmin' }, { id: 'u2', name: 'Kiran Kumar', role: 'Moderator' }, { id: 'u4', name: 'Rohit Verma', role: 'SuperAdmin' }, { id: 'u5', name: 'Divya Reddy', role: 'Moderator' }]
const NAMES = ['Anita Sharma', 'Ravi Kumar', 'Sunita Rao', 'Mohammed Iqbal', 'Lakshmi Devi', 'Prakash Nair', 'Geeta Patel', 'Venkat Reddy']
const CHANNELS = ['Web form', 'Email', 'Post'] as const
const TEXT: Record<Category, { subject: string[]; body: string[] }> = {
  nudity_impersonation: { subject: ['A profile is using my photos', 'Edited photo of me on the app'], body: ['A profile on the app is using my photographs without my permission. Please remove it.', 'A photo of me has been edited and posted without my consent. I ask for it to be removed.'] },
  legal_order: { subject: ['Removal order from an authority'], body: ['An order from an authority asks for the removal of the profile named in it. The reference is given below.'] },
  content_removal: { subject: ['Please remove a photo', 'Please remove a bio'], body: ['I would like a photo on another member’s profile removed because it is not appropriate.', 'The bio on a profile contains personal information about my family. Please remove it.'] },
  general: { subject: ['Problem with my payment', 'I cannot log in', 'Question about my data', 'My profile was suspended'], body: ['I was charged twice for my plan and would like this checked.', 'I cannot sign in to my account and the reset email does not arrive.', 'I would like to know what data you keep about me.', 'My profile was suspended and I do not understand why.'] },
}

interface Event { at: number; actor: string; text: string }
interface G {
  id: string; n: number; category: Category; receivedAt: number; channel: (typeof CHANNELS)[number]; complainant: string; email: string
  subject: string; description: string; relatedUserId: string | null
  acknowledgedAt: number | null; assignee: { id: string; name: string } | null
  order: { authority: string; reference: string; orderDate: string; summary: string; by: string; at: number } | null
  resolvedAt: number | null; resolution: { outcome: string; message: string } | null; events: Event[]
}

const CYCLE: Category[] = ['general', 'content_removal', 'general', 'nudity_impersonation', 'general', 'content_removal', 'legal_order', 'general', 'content_removal', 'nudity_impersonation']
const items: G[] = Array.from({ length: 30 }, (_, n) => {
  const category = CYCLE[n % 10]!
  const age = category === 'nudity_impersonation' ? 20 + ((n * 41) % 400) : category === 'legal_order' ? 15 + ((n * 29) % 300) : category === 'content_removal' ? 120 + ((n * 131) % 3600) : 600 + ((n * 997) % 12_000) // minutes since received: a mix of on time, near and overdue
  const receivedAt = Date.now() - age * minute
  const text = TEXT[category], name = NAMES[n % NAMES.length]!
  const g: G = {
    id: `G-${4000 + n}`, n, category, receivedAt, channel: CHANNELS[n % 3]!, complainant: name, email: `${name.split(' ')[0]!.toLowerCase()}${n}@example.com`,
    subject: text.subject[n % text.subject.length]!, description: text.body[n % text.body.length]!,
    relatedUserId: category === 'general' ? null : userStore.all()[(n * 5 + 3) % userStore.all().length]!.id,
    acknowledgedAt: null, assignee: n % 4 === 1 ? { id: 'u5', name: 'Divya Reddy' } : n % 5 === 2 ? { id: 'u2', name: 'Kiran Kumar' } : null,
    order: null, resolvedAt: null, resolution: null, events: [{ at: receivedAt, actor: 'System', text: `Received by ${CHANNELS[n % 3]!.toLowerCase()}` }],
  }
  if (n % 3 !== 0) { g.acknowledgedAt = receivedAt + Math.min(age * 0.3 * minute, 20 * hour); g.events.push({ at: g.acknowledgedAt, actor: 'Kiran Kumar', text: 'Acknowledged to the complainant' }) }
  if (category === 'legal_order' && n % 4 === 0) { g.order = { authority: 'District court', reference: `ORD/${2026}/${100 + n}`, orderDate: new Date(receivedAt).toISOString().slice(0, 10), summary: 'Removal of the profile named in the order', by: 'Kiran Kumar', at: receivedAt + 10 * minute }; g.events.push({ at: g.order.at, actor: 'Kiran Kumar', text: 'Order recorded' }) }
  if (n % 7 === 6) { // resolved: most in time, some late
    const late = n % 14 === 13
    g.resolvedAt = receivedAt + META[category].resolveHours * hour * (late ? 1.4 : 0.6)
    if (g.resolvedAt > Date.now()) g.resolvedAt = Date.now() - 5 * minute
    g.acknowledgedAt ??= receivedAt + 30 * minute; g.assignee ??= { id: 'u2', name: 'Kiran Kumar' }
    if (category === 'legal_order' && !g.order) g.order = { authority: 'District court', reference: `ORD/${2026}/${100 + n}`, orderDate: new Date(receivedAt).toISOString().slice(0, 10), summary: 'Removal of the profile named in the order', by: 'Kiran Kumar', at: receivedAt + 10 * minute } // a resolved order always has its record
    g.resolution = { outcome: 'information_provided', message: 'We looked into this and replied to the complainant.' }
    g.events.push({ at: g.resolvedAt, actor: g.assignee.name, text: 'Resolved' })
  }
  return g
})

const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString())
const ackDue = (g: G) => g.receivedAt + ACK_HOURS * hour
const resolveDue = (g: G) => g.receivedAt + META[g.category].resolveHours * hour
function nextDue(g: G): { at: number; kind: 'acknowledge' | 'resolve' } | null {
  if (g.resolvedAt) return null
  return !g.acknowledgedAt && ackDue(g) < resolveDue(g) ? { at: ackDue(g), kind: 'acknowledge' } : { at: resolveDue(g), kind: 'resolve' }
}
const allowed = (a: Actor) => a.role === 'superadmin' || a.role === 'moderator'

export function grievanceCounts(a: Actor) {
  if (!allowed(a)) return { open: 0, breached: 0 }
  const open = items.filter((g) => !g.resolvedAt)
  return { open: open.length, breached: open.filter((g) => nextDue(g)!.at < Date.now()).length }
}

export function handleGrievances(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  if (!route.startsWith('/grievances')) return NOT_HANDLED
  const { user, fail } = ctx
  if (!allowed(user)) throw fail(403, 'FORBIDDEN', 'Not allowed')
  let m: RegExpMatchArray | null
  const find = (id: string) => { const g = items.find((x) => x.id === id); if (!g) throw fail(404, 'NOT_FOUND', 'Not found'); return g }

  const item = (g: G) => {
    const nd = nextDue(g)
    return {
      id: g.id, category: g.category, category_label: META[g.category].label, subject: g.subject, received_at: iso(g.receivedAt), channel: g.channel,
      status: g.resolvedAt ? 'resolved' : g.acknowledgedAt ? 'acknowledged' : 'received', assignee: g.assignee, mine: g.assignee?.id === user.id,
      complainant: { name: g.complainant, contact_masked: maskEmail(g.email) },
      ack_hours: ACK_HOURS, ack_due_at: iso(ackDue(g)), acknowledged_at: iso(g.acknowledgedAt),
      resolve_hours: META[g.category].resolveHours, resolve_rule: META[g.category].rule, resolve_due_at: iso(resolveDue(g)), resolved_at: iso(g.resolvedAt),
      next_due_at: iso(nd?.at ?? null), next_due_kind: nd?.kind ?? null,
    }
  }

  if (method === 'GET' && route === '/grievances/assignees') return { items: ASSIGNEES }
  if (method === 'GET' && route === '/grievances') {
    const view = p.get('view'), q = (p.get('q') ?? '').toLowerCase(), category = p.get('category')
    const rows = items.filter((g) => {
      if (view === 'resolved') return !!g.resolvedAt
      if (g.resolvedAt) return false
      if (view === 'mine') return g.assignee?.id === user.id
      if (view === 'unassigned') return !g.assignee
      if (view === 'unacknowledged') return !g.acknowledgedAt
      if (view === 'overdue') return nextDue(g)!.at < Date.now()
      return true
    }).map(item).filter((r) => (!category || r.category === category) && (!q || `${r.id} ${r.complainant.name} ${r.subject}`.toLowerCase().includes(q)))
    return ctx.page(rows, p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return v === null ? '9999-12-31' : String(v) }, view === 'resolved' ? '-resolved_at' : 'next_due_at') // nearest deadline first
  }
  if (method === 'GET' && (m = route.match(/^\/grievances\/([^/]+)$/))) {
    const g = find(m[1]!), ru = g.relatedUserId ? userStore.get(g.relatedUserId) : null
    return {
      ...item(g), description: g.description, related_user: ru ? { id: ru.id, name: ru.name } : null,
      order_required: g.category === 'legal_order', order: g.order ? { authority: g.order.authority, reference: g.order.reference, order_date: g.order.orderDate, summary: g.order.summary, recorded_by: g.order.by, recorded_at: iso(g.order.at) } : null,
      resolution: g.resolution, timeline: g.events.map((e) => ({ at: iso(e.at), actor: e.actor, text: e.text })).sort((x, y) => (x.at! < y.at! ? -1 : 1)),
    }
  }
  if (method === 'PATCH' && (m = route.match(/^\/grievances\/([^/]+)$/))) {
    const g = find(m[1]!), action = String(b.action), target = `grievance:${g.id}`
    if (g.resolvedAt) throw fail(409, 'ALREADY_HANDLED', 'Already handled by another reviewer')
    const owned = !g.assignee || g.assignee.id === user.id || user.role === 'superadmin'
    const ev = (text: string) => g.events.push({ at: Date.now(), actor: user.name, text })
    if (action === 'acknowledge') { // anyone can acknowledge: the 24 hour clock must never wait on the assignee
      if (g.acknowledgedAt) throw fail(409, 'ALREADY_HANDLED', 'Already acknowledged')
      g.acknowledgedAt = Date.now(); ev('Acknowledged to the complainant'); ctx.log('grievance.acknowledge', target, String(b.reason ?? ''))
    } else if (action === 'assign') {
      if (!owned) throw fail(409, 'ALREADY_ASSIGNED', `Already assigned to ${g.assignee!.name}`)
      const to = ASSIGNEES.find((a) => a.id === String(b.assignee_id ?? user.id))
      if (!to) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { assignee_id: 'Choose who should handle this' })
      g.assignee = { id: to.id, name: to.name }; ev(`Assigned to ${to.name}`); ctx.log('grievance.assign', target, `To ${to.name}. ${b.reason ?? ''}`)
    } else if (action === 'record_order') {
      if (!owned) throw fail(409, 'ALREADY_ASSIGNED', `Already assigned to ${g.assignee!.name}`)
      if (g.category !== 'legal_order') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { order: 'Only court or government orders have an order to record' })
      const errs: Record<string, string> = {}
      if (!String(b.authority ?? '').trim()) errs.authority = 'Enter the court or authority'
      if (!String(b.reference ?? '').trim()) errs.reference = 'Enter the order reference'
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.order_date ?? '')) || String(b.order_date) > new Date().toISOString().slice(0, 10)) errs.order_date = 'Enter the order date (not in the future)'
      if (Object.keys(errs).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', errs)
      ctx.needReason(b)
      g.order = { authority: String(b.authority).trim(), reference: String(b.reference).trim(), orderDate: String(b.order_date), summary: String(b.reason), by: user.name, at: Date.now() }
      ev('Order recorded'); ctx.log('grievance.record_order', target, `${g.order.authority}, ${g.order.reference}`)
    } else if (action === 'resolve') {
      if (!owned) throw fail(409, 'ALREADY_ASSIGNED', `Already assigned to ${g.assignee!.name}`)
      if (!OUTCOMES.includes(String(b.outcome))) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { outcome: 'Choose what was done' })
      ctx.needReason(b)
      if (g.category === 'legal_order' && !g.order) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { order: 'Record the order before resolving' })
      g.acknowledgedAt ??= Date.now() // the reply also counts as the acknowledgement
      g.resolvedAt = Date.now(); g.assignee ??= { id: user.id, name: user.name }; g.resolution = { outcome: String(b.outcome), message: String(b.reason) }
      ev('Resolved'); ctx.log('grievance.resolve', target, `${b.outcome}. ${b.reason}`)
    } else throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { action: 'Unknown action' })
    return item(g)
  }
  return NOT_HANDLED
}
