/** DEV ONLY: mock announcements. Sending skips members who opted out of that channel (documentation). */
import { NOT_HANDLED, userStore, type Ctx, type MockUser } from './mock-users'

const minute = 60_000
const day = 86_400_000
const MIN_LEAD_MS = 10 * minute // time to cancel before anything goes out
const MAX_AHEAD_MS = 90 * day
const PUSH_MAX = 178
type Channel = 'push' | 'email'
interface Aud { plan: 'all' | 'free' | 'premium'; verification: 'any' | 'verified' | 'unverified'; city: string }
interface ChStats { recipients: number; skipped: number; delivered: number; failed: number }
interface Stats { targeted: number; push: ChStats; email: ChStats }
type Status = 'draft' | 'scheduled' | 'sent' | 'cancelled'
interface A {
  id: string; title: string; body: string; channels: Channel[]; audience: Aud; status: Status; scheduledAt: number | null; sentAt: number | null
  createdAt: number; updatedAt: number; createdBy: string; version: number; stats: Stats | null; events: { at: number; actor: string; text: string }[]
}

// Each member's own notification settings, so that sending can respect them.
const optedOut = (ch: Channel, u: MockUser) => (ch === 'push' ? u.n % 7 === 0 : u.n % 5 === 0)
const eligible = (a: Aud): MockUser[] => userStore.all().filter((u) => u.status === 'active' // banned, suspended and deleted accounts are skipped
  && (a.plan === 'all' || u.plan === a.plan) && (a.verification === 'any' || (a.verification === 'verified' ? u.verification === 'verified' : u.verification !== 'verified')) && (!a.city || u.city === a.city))
function estimate(a: Aud, channels: Channel[]) {
  const people = eligible(a)
  const per = (ch: Channel) => (channels.includes(ch) ? { recipients: people.filter((u) => !optedOut(ch, u)).length, skipped: people.filter((u) => optedOut(ch, u)).length } : { recipients: 0, skipped: 0 })
  return { audience_total: people.length, push: per('push'), email: per('email') }
}
const statsAt = (a: Aud, channels: Channel[]): Stats => {
  const e = estimate(a, channels), mk = (c: { recipients: number; skipped: number }): ChStats => { const failed = Math.floor(c.recipients * 0.02); return { ...c, failed, delivered: c.recipients - failed } }
  return { targeted: e.audience_total, push: mk(e.push), email: mk(e.email) }
}

const items: A[] = []
let seq = 1000
const seed = (title: string, body: string, channels: Channel[], audience: Partial<Aud>, status: Status, when: number | null, by: string, createdAgo: number) => {
  const a: A = { id: `AN-${seq++}`, title, body, channels, audience: { plan: 'all', verification: 'any', city: '', ...audience }, status, scheduledAt: status === 'scheduled' || status === 'sent' ? when : null, sentAt: status === 'sent' ? when : null,
    createdAt: Date.now() - createdAgo, updatedAt: Date.now() - createdAgo, createdBy: by, version: 1, stats: null, events: [{ at: Date.now() - createdAgo, actor: by, text: 'Draft created' }] }
  if (status === 'sent') { a.stats = statsAt(a.audience, a.channels); a.events.push({ at: when!, actor: 'System', text: 'Sent' }) }
  if (status === 'scheduled') a.events.push({ at: Date.now() - createdAgo + 5 * minute, actor: by, text: 'Scheduled' })
  if (status === 'cancelled') a.events.push({ at: Date.now() - createdAgo + 30 * minute, actor: by, text: 'Cancelled' })
  items.push(a)
}
seed('Come back with 20% off', 'Your profile is waiting. Upgrade this week and get 20% off any plan.', ['push', 'email'], { plan: 'free' }, 'sent', Date.now() - 12 * day, 'Asha Rao', 13 * day)
seed('Verify your profile', 'Verified profiles get more responses. Upload your ID in a minute.', ['email'], { verification: 'unverified' }, 'sent', Date.now() - 3 * day, 'Rohit Verma', 4 * day)
seed('Festival offer is here', 'Special festival prices on every plan until Sunday.', ['push', 'email'], { plan: 'free' }, 'scheduled', Date.now() + 2 * day, 'Asha Rao', 2 * day)
seed('Parents can now join', 'Invite a parent to view your profile. You choose what they see.', ['email'], {}, 'draft', null, 'Asha Rao', 5 * 60 * minute)
seed('Short maintenance tonight', 'We are updating the app tonight. It may be slow for a few minutes.', ['push'], {}, 'draft', null, 'Rohit Verma', 3 * 60 * minute)
seed('Wrong offer, cancelled', 'This message had the wrong price and was cancelled before sending.', ['push', 'email'], { plan: 'premium' }, 'cancelled', null, 'Asha Rao', 6 * day)

const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString())
const settle = (a: A) => { if (a.status === 'scheduled' && a.scheduledAt! <= Date.now()) { a.status = 'sent'; a.sentAt = a.scheduledAt; a.stats = statsAt(a.audience, a.channels); a.events.push({ at: a.scheduledAt!, actor: 'System', text: 'Sent' }) } }
const idempotent = new Map<string, unknown>()

export function handleAnnouncements(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  if (!route.startsWith('/announcements')) return NOT_HANDLED
  const { user, fail } = ctx
  if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
  let m: RegExpMatchArray | null
  const find = (id: string) => { const a = items.find((x) => x.id === id); if (!a) throw fail(404, 'NOT_FOUND', 'Not found'); settle(a); return a }
  const item = (a: A) => ({ id: a.id, title: a.title, body: a.body, channels: a.channels, audience: a.audience, status: a.status, scheduled_at: iso(a.scheduledAt), sent_at: iso(a.sentAt), created_at: iso(a.createdAt), updated_at: iso(a.updatedAt), created_by: a.createdBy, version: a.version, stats: a.stats })
  const replay = (key: string) => (ctx.idempotencyKey && idempotent.has(`${key}:${ctx.idempotencyKey}`) ? idempotent.get(`${key}:${ctx.idempotencyKey}`) : undefined)
  const remember = (key: string, v: unknown) => { if (ctx.idempotencyKey) idempotent.set(`${key}:${ctx.idempotencyKey}`, v); return v }

  const audienceOf = (raw: unknown): Aud => {
    const r = (raw ?? {}) as Record<string, unknown>, e: Record<string, string> = {}
    const plan = String(r.plan ?? 'all'), verification = String(r.verification ?? 'any'), city = String(r.city ?? '')
    if (!['all', 'free', 'premium'].includes(plan)) e.plan = 'Choose all, free or premium'
    if (!['any', 'verified', 'unverified'].includes(verification)) e.verification = 'Choose any, verified or not verified'
    if (city && !userStore.all().some((u) => u.city === city)) e.city = 'Choose a city from the list'
    if (Object.keys(e).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', e)
    return { plan: plan as Aud['plan'], verification: verification as Aud['verification'], city }
  }
  const validate = (v: Record<string, unknown>) => {
    const e: Record<string, string> = {}
    const title = String(v.title ?? '').trim(), body = String(v.body ?? '').trim()
    const channels = (Array.isArray(v.channels) ? v.channels : []).map(String) as Channel[]
    if (title.length < 3 || title.length > 60) e.title = 'Use 3 to 60 characters'
    if (channels.length === 0 || channels.some((c) => c !== 'push' && c !== 'email')) e.channels = 'Choose push, email or both'
    if (body.length < 10) e.body = 'Write at least 10 characters'
    else if (channels.includes('push') && body.length > PUSH_MAX) e.body = `A push message can be up to ${PUSH_MAX} characters. This one is ${body.length}`
    else if (body.length > 1000) e.body = 'Keep it under 1,000 characters'
    let audience: Aud | null = null
    try { audience = audienceOf(v.audience) } catch (x) { Object.assign(e, (x as { details?: Record<string, string> }).details ?? {}) }
    if (Object.keys(e).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', e)
    return { title, body, channels: [...new Set(channels)], audience: audience! }
  }

  if (method === 'GET' && route === '/announcements/options') return { cities: [...new Set(userStore.all().map((u) => u.city))].sort() }
  if (method === 'POST' && route === '/announcements/preview') { // how many members would get it, after their notification settings
    const channels = (Array.isArray(b.channels) ? b.channels : []).map(String) as Channel[]
    return estimate(audienceOf(b.audience), channels.filter((c) => c === 'push' || c === 'email'))
  }
  if (method === 'GET' && route === '/announcements') {
    const st = p.get('status')
    items.forEach(settle)
    return ctx.page(items.filter((a) => !st || a.status === st).map(item), p, (r, k) => String((r as unknown as Record<string, unknown>)[k] ?? '9999'), '-created_at')
  }
  if (method === 'POST' && route === '/announcements') {
    const hit = replay('create'); if (hit) return hit
    const v = validate(b)
    const a: A = { id: `AN-${seq++}`, ...v, status: 'draft', scheduledAt: null, sentAt: null, createdAt: Date.now(), updatedAt: Date.now(), createdBy: user.name, version: 1, stats: null, events: [{ at: Date.now(), actor: user.name, text: 'Draft created' }] }
    items.push(a); ctx.log('announcement.create', `announcement:${a.id}`, a.title)
    return remember('create', item(a))
  }
  if (method === 'GET' && (m = route.match(/^\/announcements\/([^/]+)$/))) {
    const a = find(m[1]!)
    return { ...item(a), estimate: estimate(a.audience, a.channels), timeline: a.events.map((e) => ({ at: iso(e.at), actor: e.actor, text: e.text })).sort((x, y) => (x.at! < y.at! ? -1 : 1)) }
  }
  if (method === 'PATCH' && (m = route.match(/^\/announcements\/([^/]+)$/))) {
    const a = find(m[1]!)
    if (ctx.ifMatch !== undefined && ctx.ifMatch !== String(a.version)) throw fail(409, 'CONFLICT', 'This announcement was changed by someone else. Reload to see the latest version.')
    if (a.status !== 'draft') throw fail(409, 'NOT_A_DRAFT', 'Only drafts can be edited. Duplicate it to make a new draft.')
    Object.assign(a, validate(b)); a.version++; a.updatedAt = Date.now(); a.events.push({ at: Date.now(), actor: user.name, text: 'Draft edited' }); ctx.log('announcement.edit', `announcement:${a.id}`, a.title)
    return item(a)
  }
  if (method === 'POST' && (m = route.match(/^\/announcements\/([^/]+)\/(schedule|cancel|duplicate)$/))) {
    const a = find(m[1]!), what = m[2]!
    const hit = replay(`${what}:${a.id}`); if (hit) return hit // the same request again never schedules twice
    if (what === 'schedule') {
      if (a.status !== 'draft') throw fail(409, 'NOT_A_DRAFT', 'Only drafts can be scheduled')
      const at = new Date(String(b.send_at ?? '')).getTime()
      if (!Number.isFinite(at)) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { send_at: 'Choose a date and time' })
      if (at < Date.now() + MIN_LEAD_MS) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { send_at: 'Choose a time at least 10 minutes from now, so there is time to cancel' })
      if (at > Date.now() + MAX_AHEAD_MS) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { send_at: 'Choose a time within the next 90 days' })
      const e = estimate(a.audience, a.channels)
      if (e.push.recipients + e.email.recipients === 0) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { audience: 'No one would receive this. Widen the audience or choose another channel' })
      a.status = 'scheduled'; a.scheduledAt = at; a.version++; a.updatedAt = Date.now(); a.events.push({ at: Date.now(), actor: user.name, text: `Scheduled for ${new Date(at).toISOString()}` }); ctx.log('announcement.schedule', `announcement:${a.id}`, `${a.title}, ${e.push.recipients} push and ${e.email.recipients} email. ${b.reason ?? ''}`)
      return remember(`schedule:${a.id}`, item(a))
    }
    if (what === 'cancel') {
      if (a.status !== 'scheduled') throw fail(409, 'ALREADY_HANDLED', a.status === 'sent' ? 'It has already been sent' : 'Only a scheduled announcement can be cancelled')
      ctx.needReason(b); a.status = 'cancelled'; a.version++; a.updatedAt = Date.now(); a.events.push({ at: Date.now(), actor: user.name, text: 'Cancelled' }); ctx.log('announcement.cancel', `announcement:${a.id}`, `${a.title}. ${b.reason}`)
      return item(a)
    }
    const copy: A = { ...a, id: `AN-${seq++}`, title: `${a.title} (copy)`.slice(0, 60), status: 'draft', scheduledAt: null, sentAt: null, stats: null, createdAt: Date.now(), updatedAt: Date.now(), createdBy: user.name, version: 1, audience: { ...a.audience }, channels: [...a.channels], events: [{ at: Date.now(), actor: user.name, text: `Duplicated from ${a.id}` }] }
    items.push(copy); ctx.log('announcement.create', `announcement:${copy.id}`, `Copy of ${a.id}`)
    return remember(`duplicate:${a.id}`, item(copy))
  }
  return NOT_HANDLED
}
