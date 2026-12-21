/** DEV ONLY: mock parent links. A parent is linked only with the adult member's consent (documentation). */
import { maskEmail, maskPhone } from './masking'
import { NOT_HANDLED, userStore, type Ctx } from './mock-users'

const day = 86_400_000
const hour = 3_600_000
const FIELDS = ['Photos', 'Education and work', 'Family details', 'Horoscope', 'Partner preferences', 'Contact details']
const PARENT_NAMES = ['Sarojini Devi', 'Narayana Rao', 'Padma Kumari', 'Venkata Subbaiah', 'Radha Krishnan', 'Vijaya Lakshmi', 'Gopal Naidu', 'Savitri Bai']
const RELATIONS = ['Mother', 'Father', 'Guardian', 'Mother']

type LStatus = 'requested' | 'approved' | 'revoked' | 'rejected'
type Consent = 'pending' | 'given' | 'declined' | 'withdrawn'
type PV = 'verified' | 'pending' | 'rejected'
interface L {
  id: string; userId: string; parent: { name: string; relation: string; phone: string; email: string }; parentVerification: PV
  consent: Consent; consentAt: number | null; consentFields: string[]; status: LStatus; requestedAt: number
  decidedAt: number | null; decidedBy: string | null; sharedFields: string[]; note: string; events: { at: number; actor: string; text: string }[]
}

const links: L[] = Array.from({ length: 16 }, (_, n): L => {
  const u = userStore.all()[(n * 9 + 4) % userStore.all().length]!
  const requestedAt = Date.now() - ((n * 13) % 10 + 1) * day - n * 60_000
  const k = n % 8
  const consentFields = [FIELDS.slice(0, 3), [FIELDS[0]!, FIELDS[3]!, FIELDS[4]!, FIELDS[2]!], [FIELDS[0]!, FIELDS[1]!, FIELDS[3]!, FIELDS[5]!]][n % 3]!
  const given = [0, 2, 3, 4].includes(k)
  const l: L = {
    id: `GL-${8000 + n}`, userId: u.id, parent: { name: PARENT_NAMES[n % 8]!, relation: RELATIONS[n % 4]!, phone: `9${String(100000000 + n * 7919)}`, email: `${PARENT_NAMES[n % 8]!.split(' ')[0]!.toLowerCase()}${n}@example.com` },
    parentVerification: k === 2 ? 'pending' : 'verified', consent: k === 1 ? 'pending' : k === 7 ? 'declined' : k === 5 || k === 6 ? 'withdrawn' : 'given',
    consentAt: k === 1 ? null : requestedAt + hour, consentFields: k === 1 || k === 7 ? [] : consentFields,
    status: k === 3 || k === 5 ? 'approved' : k === 6 ? 'revoked' : k === 7 ? 'rejected' : 'requested', requestedAt, decidedAt: null, decidedBy: null, sharedFields: [], note: '',
    events: [{ at: requestedAt, actor: PARENT_NAMES[n % 8]!, text: 'Asked to link as a parent' }],
  }
  if (l.consentAt) l.events.push({ at: l.consentAt, actor: u.name, text: given ? 'Gave consent' : k === 7 ? 'Declined consent' : 'Gave consent' })
  if (l.status === 'approved') { l.decidedAt = requestedAt + 2 * day; l.decidedBy = 'Kiran Kumar'; l.sharedFields = [...consentFields]; l.events.push({ at: l.decidedAt, actor: 'Kiran Kumar', text: 'Approved' }) }
  if (k === 5 || k === 6) l.events.push({ at: requestedAt + 5 * day, actor: u.name, text: 'Withdrew consent' })
  if (k === 6) { l.decidedAt = requestedAt + 6 * day; l.decidedBy = 'Asha Rao'; l.note = 'The member withdrew consent.'; l.events.push({ at: l.decidedAt, actor: 'Asha Rao', text: 'Access revoked' }) }
  if (k === 7) { l.decidedAt = requestedAt + 2 * day; l.decidedBy = 'Kiran Kumar'; l.note = 'The member did not agree.'; l.events.push({ at: l.decidedAt, actor: 'Kiran Kumar', text: 'Rejected' }) }
  return l
})

const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString())
const attention = (l: L) => l.status === 'approved' && l.consent === 'withdrawn' // the parent still has access after the member took consent back

export function handleGuardians(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  if (!route.startsWith('/guardian-links')) return NOT_HANDLED
  const { user, fail } = ctx
  if (user.role !== 'superadmin' && user.role !== 'moderator') throw fail(403, 'FORBIDDEN', 'Not allowed')
  let m: RegExpMatchArray | null
  const find = (id: string) => { const l = links.find((x) => x.id === id); if (!l) throw fail(404, 'NOT_FOUND', 'Not found'); return l }
  const child = (l: L) => userStore.get(l.userId)!
  const item = (l: L) => ({
    id: l.id, status: l.status, requested_at: iso(l.requestedAt), decided_at: iso(l.decidedAt), decided_by: l.decidedBy,
    parent: { name: l.parent.name, relation: l.parent.relation, phone_masked: maskPhone(l.parent.phone), email_masked: maskEmail(l.parent.email), verification: l.parentVerification },
    child: { id: l.userId, name: child(l).name, age: child(l).age },
    consent: { status: l.consent, at: iso(l.consentAt), fields: l.consentFields }, shared_fields: l.sharedFields, needs_attention: attention(l),
  })

  if (method === 'GET' && route === '/guardian-links') {
    const view = p.get('view'), status = p.get('status'), consent = p.get('consent'), q = (p.get('q') ?? '').toLowerCase()
    const rows = [...links].sort((x, y) => x.requestedAt - y.requestedAt).filter((l) => {
      if (userStore.get(l.userId)!.status === 'deleted') return false
      if (view === 'attention') return attention(l)
      if (view === 'waiting') return l.status === 'requested'
      return true
    }).map(item).filter((r) => (!status || r.status === status) && (!consent || r.consent.status === consent) && (!q || `${r.id} ${r.parent.name} ${r.child.name} ${r.child.id}`.toLowerCase().includes(q)))
    return ctx.page(rows, p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return String(v ?? '').toLowerCase() }, 'requested_at')
  }
  if (method === 'GET' && (m = route.match(/^\/guardian-links\/([^/]+)$/))) {
    const l = find(m[1]!)
    return { ...item(l), note: l.note, available_fields: FIELDS, timeline: l.events.map((e) => ({ at: iso(e.at), actor: e.actor, text: e.text })).sort((a, c) => (a.at! < c.at! ? -1 : 1)) }
  }
  if (method === 'PATCH' && (m = route.match(/^\/guardian-links\/([^/]+)$/))) {
    const l = find(m[1]!), action = String(b.action), target = `user:${l.userId}`
    const ev = (text: string) => l.events.push({ at: Date.now(), actor: user.name, text })
    if (action === 'approve') {
      if (l.status !== 'requested') throw fail(409, 'ALREADY_HANDLED', 'Already handled by another reviewer')
      // The adult member's consent comes first, and the parent must be verified.
      if (l.consent !== 'given') throw fail(422, 'CONSENT_REQUIRED', 'Invalid input', { consent: l.consent === 'pending' ? 'The member has not answered yet' : l.consent === 'declined' ? 'The member declined' : 'The member withdrew consent' })
      if (l.parentVerification !== 'verified') throw fail(422, 'PARENT_NOT_VERIFIED', 'Invalid input', { parent: 'The parent is not verified yet' })
      const fields = Array.isArray(b.fields) ? (b.fields as unknown[]).map(String) : l.consentFields
      if (fields.length === 0) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { fields: 'Choose at least one field to share' })
      if (fields.some((f) => !l.consentFields.includes(f))) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { fields: 'A parent can only see what the member agreed to share' }) // admins can narrow access, never widen it
      l.status = 'approved'; l.sharedFields = fields; l.decidedAt = Date.now(); l.decidedBy = user.name; ev('Approved'); ctx.log('guardian.approve', target, `${l.id}, ${fields.length} fields. ${b.reason ?? ''}`)
    } else if (action === 'reject') {
      if (l.status !== 'requested') throw fail(409, 'ALREADY_HANDLED', 'Already handled by another reviewer')
      ctx.needReason(b); l.status = 'rejected'; l.decidedAt = Date.now(); l.decidedBy = user.name; l.note = String(b.reason); ev('Rejected'); ctx.log('guardian.reject', target, `${l.id}. ${b.reason}`)
    } else if (action === 'revoke') {
      if (l.status !== 'approved') throw fail(409, 'ALREADY_HANDLED', 'Access is not active')
      ctx.needReason(b); l.status = 'revoked'; l.sharedFields = []; l.decidedAt = Date.now(); l.decidedBy = user.name; l.note = String(b.reason); ev('Access revoked'); ctx.log('guardian.revoke', target, `${l.id}. ${b.reason}`)
    } else throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { action: 'Unknown action' })
    return item(l)
  }
  return NOT_HANDLED
}
