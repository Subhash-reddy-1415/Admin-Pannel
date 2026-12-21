/** DEV ONLY: mock data and rules for the Users screens. Mirrors the role rules in the documentation. */
import type { Page } from './api-client'
import { toCsv } from './csv'
import { maskEmail, maskPhone } from './masking'
import type { Role } from './permissions'

export interface Actor { id: string; name: string; role: Role; tenantId: string | null }
export interface HistoryItem { id: string; at: string; actor: string; action: string; reason: string }
export interface Ctx {
  /** The If-Match header of the request, when the screen sent one. */
  ifMatch?: string
  /** The Idempotency-Key header of the request, when the screen sent one. */
  idempotencyKey?: string
  /** Staff accounts, supplied by the mock API (tenants need to see and assign moderators). */
  staff?: { list: () => { id: string; name: string; email: string; role: string; tenantId: string | null; status: string }[]; assign: (staffId: string, tenantId: string) => void }
  /** Hooks into the signed-in staff member's own login record (password), supplied by the mock API. */
  account?: { checkPassword: (pw: string) => boolean; setPassword: (pw: string) => void }
  /** Payments for one member, from the payments store (so the user page and the payments screen agree). */
  paymentsFor?: (userId: string) => { id: string; plan: string; amount: number; status: string; created_at: string }[]
  user: Actor
  fail: (status: number, code: string, message: string, details?: Record<string, unknown>) => Error
  needReason: (b: Record<string, unknown>) => void
  needTotp: (b: Record<string, unknown>) => void
  page: <T>(rows: T[], p: URLSearchParams, get: (r: T, k: string) => string | number, def: string) => Page<T>
  log: (action: string, target: string, reason?: string) => void
  history: (target: string) => HistoryItem[]
  tenantName: (id: string | null) => { id: string; name: string } | null
}
export const NOT_HANDLED = Symbol('not-handled')


type UStatus = 'active' | 'suspended' | 'banned' | 'deleted'
type Verif = 'unverified' | 'pending' | 'verified' | 'rejected'
interface U {
  n: number; id: string; name: string; gender: 'Female' | 'Male'; age: number; city: string; phone: string; email: string
  status: UStatus; suspendedUntil: string | null; plan: 'free' | 'premium'; verification: Verif; completion: number
  lastActive: string; joined: string; tenantId: string | null; warnings: number
}

const day = 86_400_000
function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const pick = <T,>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length)]!

const FEMALE = ['Ananya', 'Priya', 'Divya', 'Sravani', 'Keerthi', 'Meghana', 'Lavanya', 'Harini', 'Pooja', 'Swathi']
const MALE = ['Rahul', 'Arjun', 'Karthik', 'Vikram', 'Suresh', 'Naveen', 'Pranav', 'Sandeep', 'Ravi', 'Manoj']
const LAST = ['Reddy', 'Sharma', 'Naidu', 'Iyer', 'Rao', 'Gupta', 'Nair', 'Patel', 'Chowdary', 'Varma']
const CITIES = ['Hyderabad', 'Bengaluru', 'Chennai', 'Pune', 'Mumbai', 'Vijayawada', 'Kadapa', 'Visakhapatnam']
const EDU = ['B.Tech', 'MBBS', 'MBA', 'B.Com', 'M.Sc', 'B.Sc Nursing', 'MCA']
const JOBS = ['Software engineer', 'Doctor', 'Teacher', 'Accountant', 'Business owner', 'Civil engineer', 'Bank officer']
const RELIGIONS = ['Hindu', 'Christian', 'Muslim', 'Sikh', 'Jain']
const RASHI = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya', 'Tula', 'Vrischika', 'Dhanu', 'Makara', 'Kumbha', 'Meena']
const STAR = ['Ashwini', 'Rohini', 'Pushya', 'Hasta', 'Swati', 'Anuradha', 'Shravana', 'Revati']

const users: U[] = Array.from({ length: 120 }, (_, n) => {
  const r = rng(n + 7)
  const gender = r() < 0.5 ? 'Female' : 'Male'
  const first = pick(r, gender === 'Female' ? FEMALE : MALE), last = pick(r, LAST)
  const v = r(), s = r()
  return {
    n, id: `U-${10400 + n}`, name: `${first} ${last}`, gender, age: 22 + Math.floor(r() * 14), city: pick(r, CITIES),
    phone: `9000${String(100000 + Math.floor(r() * 899999))}`, email: `${first}.${last}${n}@example.com`.toLowerCase(),
    status: s < 0.88 ? 'active' : s < 0.96 ? 'suspended' : 'banned',
    suspendedUntil: s >= 0.88 && s < 0.96 ? new Date(Date.now() + Math.ceil(r() * 20) * day).toISOString() : null,
    plan: r() < 0.25 ? 'premium' : 'free',
    verification: v < 0.55 ? 'verified' : v < 0.75 ? 'pending' : v < 0.85 ? 'rejected' : 'unverified',
    completion: 35 + Math.floor(r() * 66), lastActive: new Date(Date.now() - Math.floor(r() * 30 * day)).toISOString(),
    joined: new Date(Date.now() - (2 + Math.floor(r() * 400)) * day).toISOString(),
    tenantId: n % 5 === 0 ? 't1' : n % 7 === 0 ? 't2' : null, warnings: r() < 0.15 ? 1 : 0,
  }
})

const photoMod = new Map<string, 'pending' | 'approved' | 'rejected'>() // `${userId}:${photoId}`
const bioMod = new Map<string, 'pending' | 'approved' | 'rejected'>() // userId
const BIOS = [
  'I work in a steady job and enjoy cooking, travel and long walks. Looking for a kind, family-minded partner.',
  'Close to my family and values. I like music, cricket and weekend drives.',
  'Please contact me on my personal number, I will share it after you reply.',
  'Simple, honest and cheerful. I enjoy reading and spending time with friends.',
  'Visit my shop for the best wedding discounts and offers.',
  'I believe in respect and good communication. Hoping to meet someone with similar values.',
]
const bioText = (u: U) => BIOS[u.n % 6]!
const docKind = (u: U) => (['Aadhaar card', 'Passport', 'Driving licence'] as const)[u.n % 3]!
// ---- Sanctions and appeals (read by the enforcement screen, written by users/reports actions) ----
export interface Sanction { id: string; userId: string; type: 'suspension' | 'ban'; reason: string; issuedBy: { id: string; name: string }; startedAt: number; expiresAt: number | null; status: 'active' | 'lifted'; endedAt: number | null; endNote: string }
export interface Appeal { id: string; sanctionId: string; userId: string; message: string; submittedAt: number; status: 'pending' | 'upheld' | 'overturned'; decidedBy: { id: string; name: string } | null; decidedAt: number | null; decisionReason: string }
const sanctions: Sanction[] = []
const appeals: Appeal[] = []
let sanctionSeq = 2000
let appealSeq = 600
const STAFF_NAME: Record<string, string> = { u1: 'Asha Rao', u2: 'Kiran Kumar', u3: 'Meera Nair', u4: 'Rohit Verma', u5: 'Divya Reddy' }
function addSanction(u: U, type: 'suspension' | 'ban', days: number | null, by: { id: string; name: string }, reason: string): Sanction {
  const now = Date.now()
  for (const old of sanctions.filter((x) => x.userId === u.id && x.status === 'active')) { old.status = 'lifted'; old.endedAt = now; old.endNote = 'Replaced by a newer action' }
  const sanction: Sanction = { id: `S-${sanctionSeq++}`, userId: u.id, type, reason, issuedBy: by, startedAt: now, expiresAt: days ? now + days * 86_400_000 : null, status: 'active', endedAt: null, endNote: '' }
  sanctions.push(sanction)
  return sanction
}
const SUSP_REASONS = ['Repeated rude messages', 'Sharing contact details in chat', 'Misleading profile details', 'Spam messages to many members']
const BAN_REASONS = ['Confirmed fake profile', 'Asked members for money', 'Serious harassment']
const APPEAL_TEXT = ['I did not mean to break the rules. Please review my account again.', 'My message was misunderstood. I apologise and will be careful.', 'I shared my number by mistake and have removed it.', 'I believe this was a mistake, my details are genuine.']
const sample = (label: string, hue: number) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='480' height='320'><rect width='100%' height='100%' fill='hsl(${hue},35%,42%)'/><text x='50%' y='50%' fill='white' font-size='26' text-anchor='middle' font-family='sans-serif'>${label}</text></svg>`)}`
const visible = (a: Actor, u: U) => u.status !== 'deleted' && (a.role !== 'tenant_moderator' || u.tenantId === a.tenantId)
const maxSuspendDays = (role: Role) => (role === 'superadmin' ? 90 : role === 'moderator' ? 30 : 7)

function listItem(u: U, ctx: Ctx) {
  return { id: u.id, name: u.name, status: u.status, plan: u.plan, verification: u.verification, completion: u.completion, last_active: u.lastActive, joined: u.joined, phone_masked: maskPhone(u.phone), email_masked: maskEmail(u.email), tenant: ctx.tenantName(u.tenantId) }
}

function detail(u: U, ctx: Ctx) {
  const r = rng(u.n + 99)
  const reports = u.n % 4 === 0 ? 2 : u.n % 3 === 0 ? 1 : 0
  const cats = ['Harassment', 'Fake profile', 'Inappropriate photo', 'Spam', 'Asking for money']
  return {
    ...listItem(u, ctx), age: u.age, gender: u.gender, city: u.city, suspended_until: u.suspendedUntil, warnings: u.warnings,
    contact: { phone: maskPhone(u.phone), email: maskEmail(u.email) },
    profile: { Height: `${150 + Math.floor(r() * 35)} cm`, 'Marital status': 'Never married', Religion: pick(r, RELIGIONS), 'Mother tongue': pick(r, ['Telugu', 'Tamil', 'Kannada', 'Hindi']), Education: pick(r, EDU), Occupation: pick(r, JOBS) },
    family: { 'Family type': pick(r, ['Nuclear', 'Joint']), Father: pick(r, JOBS), Mother: pick(r, ['Homemaker', ...JOBS]), Siblings: `${Math.floor(r() * 3)}` },
    horoscope: { Rashi: pick(r, RASHI), Nakshatra: pick(r, STAR), Manglik: pick(r, ['No', 'No', 'Yes']) },
    preferences: { 'Age range': `${u.age - 3} to ${u.age + 4}`, Location: `${pick(r, CITIES)} or nearby`, Education: pick(r, EDU), Religion: pick(r, RELIGIONS) },
    photos: Array.from({ length: 2 + (u.n % 3) }, (_, i) => ({ id: `ph${i + 1}`, label: `Photo ${i + 1}`, moderation: photoMod.get(`${u.id}:ph${i + 1}`) ?? 'approved' })),
    bio: { text: bioText(u), moderation: bioMod.get(u.id) ?? 'approved' },
    documents: u.verification === 'unverified' ? [] : [{ id: 'doc1', kind: docKind(u), status: u.verification, uploaded_at: u.joined }],
    reports: Array.from({ length: reports }, (_, i) => ({ id: `R-${5000 + u.n * 3 + i}`, category: cats[(u.n + i) % cats.length]!, severity: (['Low', 'Medium', 'High'] as const)[(u.n + i) % 3]!, status: i === 0 ? 'Open' : 'Resolved', created_at: new Date(Date.now() - (3 + i * 9) * day).toISOString() })),
    ...(ctx.user.role === 'superadmin' ? { payments: ctx.paymentsFor ? ctx.paymentsFor(u.id) : [] } : {}),
    history: ctx.history(`user:${u.id}`),
  }
}

// ---- Verification queue ----
interface VReq { id: string; userId: string; submittedAt: string; docKind: string; status: 'pending' | 'approved' | 'rejected' | 'reupload'; claimedBy: { id: string; name: string } | null; claimedAt: number }
const CLAIM_MS = 15 * 60_000 // a claim lock lapses after 15 minutes
const vreqs: VReq[] = users.filter((u) => u.verification === 'pending').map((u) => ({
  id: `V-${3000 + u.n}`, userId: u.id, submittedAt: new Date(Date.now() - ((u.n % 12) + 1) * day - u.n * 7 * 60_000).toISOString(), docKind: docKind(u), status: 'pending',
  claimedBy: u.n % 6 === 1 ? { id: 'u5', name: 'Divya Reddy' } : null, claimedAt: Date.now() - 5 * 60_000,
}))
const activeClaim = (r: VReq) => (r.claimedBy && Date.now() - r.claimedAt < CLAIM_MS ? r.claimedBy : null)
const userOf = (r: VReq) => users.find((u) => u.id === r.userId)!
const closeRequest = (userId: string, status: VReq['status']) => { const r = vreqs.find((x) => x.userId === userId && x.status === 'pending'); if (r) { r.status = status; r.claimedBy = null } }
const inScope = (a: Actor, r: VReq) => visible(a, userOf(r))
export const queueCount = (a: Actor) => vreqs.filter((r) => r.status === 'pending' && inScope(a, r)).length

function vItem(r: VReq, ctx: Ctx) {
  const u = userOf(r), c = activeClaim(r)
  return {
    id: r.id, status: r.status, submitted_at: r.submittedAt, document_kind: r.docKind, claimed_by: c, mine: c?.id === ctx.user.id,
    claim_expires_at: c ? new Date(r.claimedAt + CLAIM_MS).toISOString() : null,
    user: { id: u.id, name: u.name, age: u.age, gender: u.gender, city: u.city, plan: u.plan, tenant: ctx.tenantName(u.tenantId) },
  }
}

function handleVerifications(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  const { user, fail } = ctx
  let m: RegExpMatchArray | null
  const find = (id: string) => { const r = vreqs.find((x) => x.id === id); if (!r || !inScope(user, r)) throw fail(404, 'NOT_FOUND', 'Not found'); return r }
  const take = (r: VReq) => { // claim lock: one reviewer at a time
    if (r.status !== 'pending') throw fail(409, 'ALREADY_HANDLED', 'Already handled by another reviewer')
    const c = activeClaim(r)
    if (c && c.id !== user.id) throw fail(409, 'ALREADY_CLAIMED', `Already being reviewed by ${c.name}`)
    r.claimedBy = { id: user.id, name: user.name }; r.claimedAt = Date.now()
  }

  if (method === 'GET' && route === '/verifications') {
    const view = p.get('view')
    const rows = vreqs.filter((r) => r.status === 'pending' && inScope(user, r)).map((r) => vItem(r, ctx))
      .filter((r) => (view === 'mine' ? r.mine : view === 'unclaimed' ? !r.claimed_by : true))
    return ctx.page(rows, p, (r, k) => String((r as unknown as Record<string, unknown>)[k] ?? ''), 'submitted_at') // oldest first
  }
  if (method === 'POST' && route === '/verifications/claim-next') {
    const next = vreqs.filter((r) => r.status === 'pending' && inScope(user, r) && (!activeClaim(r) || activeClaim(r)!.id === user.id)).sort((x, y) => (x.submittedAt < y.submittedAt ? -1 : 1))[0]
    if (!next) throw fail(404, 'NOT_FOUND', 'Nothing is waiting for review')
    take(next); return vItem(next, ctx)
  }
  if (method === 'GET' && (m = route.match(/^\/verifications\/([^/]+)$/))) {
    const r = find(m[1]!), d = detail(userOf(r), ctx)
    return { ...vItem(r, ctx), profile: d.profile, photos: d.photos, document: { id: 'doc1', kind: r.docKind } }
  }
  if (method === 'POST' && (m = route.match(/^\/verifications\/([^/]+)\/(claim|release|decision)$/))) {
    const r = find(m[1]!), what = m[2]
    if (what === 'claim') { take(r); return vItem(r, ctx) }
    if (what === 'release') { if (activeClaim(r)?.id === user.id) r.claimedBy = null; return {} }
    // decision: only the current holder of the claim on a still-open request
    if (r.status !== 'pending' || activeClaim(r)?.id !== user.id) throw fail(409, 'ALREADY_HANDLED', 'Already handled by another reviewer')
    const decision = String(b.decision), u = userOf(r), target = `user:${u.id}`
    if (decision === 'approve') { u.verification = 'verified'; r.status = 'approved'; ctx.log('verification.approve', target, String(b.reason ?? '')) }
    else if (decision === 'reject' || decision === 'reupload') {
      ctx.needReason(b)
      const note = `${b.reason_code ? `${b.reason_code}: ` : ''}${b.reason}`
      if (decision === 'reject') { u.verification = 'rejected'; r.status = 'rejected'; ctx.log('verification.reject', target, note) }
      else { u.verification = 'unverified'; r.status = 'reupload'; ctx.log('verification.request_reupload', target, note) }
    } else throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { decision: 'Choose approve, reject or re-upload' })
    r.claimedBy = null
    return { id: r.id, status: r.status }
  }
  return NOT_HANDLED
}

export function handleUsers(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  const { user, fail } = ctx
  let m: RegExpMatchArray | null
  const find = (id: string) => { const u = users.find((x) => x.id === id); if (!u || !visible(user, u)) throw fail(404, 'NOT_FOUND', 'Not found'); return u } // other tenants' records look missing
  if (route.startsWith('/verifications')) return handleVerifications(method, route, p, b, ctx)

  if (method === 'GET' && route === '/users') {
    const q = (p.get('q') ?? '').toLowerCase()
    const rows = users.filter((u) => visible(user, u) && (!q || `${u.name} ${u.id}`.toLowerCase().includes(q))
      && (!p.get('status') || u.status === p.get('status')) && (!p.get('plan') || u.plan === p.get('plan')) && (!p.get('verification') || u.verification === p.get('verification')))
    return ctx.page(rows.map((u) => listItem(u, ctx)), p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return typeof v === 'number' ? v : String(v ?? '').toLowerCase() }, '-joined')
  }
  if (method === 'GET' && (m = route.match(/^\/users\/([^/]+)$/))) return detail(find(m[1]!), ctx)

  if (method === 'GET' && (m = route.match(/^\/users\/([^/]+)\/media\/([^/]+)\/url$/))) { // signed URL, fetched only when someone opens the file
    const u = find(m[1]!)
    return { url: sample(m[2]!.startsWith('doc') ? 'Sample ID document' : `Sample photo ${m[2]}`, (u.n * 37) % 360), expires_at: new Date(Date.now() + 5 * 60_000).toISOString() }
  }
  if (method === 'POST' && (m = route.match(/^\/users\/([^/]+)\/reveal$/))) {
    if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
    const u = find(m[1]!); ctx.needReason(b)
    ctx.log('user.reveal', `user:${u.id}`, String(b.reason))
    return { phone: `+91 ${u.phone}`, email: u.email }
  }
  if (method === 'POST' && (m = route.match(/^\/users\/([^/]+)\/actions$/))) {
    const u = find(m[1]!); const type = String(b.type); ctx.needReason(b)
    const reason = String(b.reason), target = `user:${u.id}`
    const deny = () => { throw fail(403, 'FORBIDDEN', 'Not allowed') }
    if (type === 'verify') { u.verification = 'verified'; closeRequest(u.id, 'approved'); ctx.log('user.verify', target, reason) }
    else if (type === 'warn') { u.warnings++; ctx.log('user.warn', target, reason) }
    else if (type === 'suspend') {
      const days = Number(b.days), max = maxSuspendDays(user.role)
      if (!Number.isInteger(days) || days < 1) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { days: 'Choose how long' })
      if (days > max) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { days: `Your role can suspend for up to ${max} days` })
      if (u.status === 'banned') throw fail(409, 'ALREADY_BANNED', 'This user is already banned')
      u.status = 'suspended'; u.suspendedUntil = new Date(Date.now() + days * day).toISOString(); addSanction(u, 'suspension', days, { id: user.id, name: user.name }, reason); ctx.log('user.suspend', target, `${days} days. ${reason}`)
    } else if (type === 'ban') {
      if (user.role !== 'superadmin') deny()
      ctx.needTotp(b)
      u.status = 'banned'; u.suspendedUntil = null; addSanction(u, 'ban', null, { id: user.id, name: user.name }, reason); ctx.log('user.ban', target, reason)
    } else if (type === 'recommend_ban') {
      if (user.role !== 'moderator') deny() // Moderators recommend, SuperAdmin decides
      ctx.log('user.recommend_ban', target, reason)
    } else if (type === 'force_logout') { if (user.role !== 'superadmin') deny(); ctx.log('user.force_logout', target, reason) }
    else if (type === 'delete') {
      if (user.role !== 'superadmin') deny()
      ctx.needTotp(b)
      u.status = 'deleted'; ctx.log('user.delete', target, reason)
    } else throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { type: 'Unknown action' })
    return detail(u, ctx)
  }
  if (method === 'POST' && route === '/exports' && b.kind === 'users') {
    if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
    ctx.needReason(b); ctx.needTotp(b)
    const f = (b.filters ?? {}) as Record<string, string>
    const rows = users.filter((u) => visible(user, u) && (!f.status || u.status === f.status) && (!f.plan || u.plan === f.plan) && (!f.verification || u.verification === f.verification))
    const csv = toCsv([['ID', 'Name', 'Status', 'Plan', 'Verification', 'Profile completion %', 'Joined (UTC)'], ...rows.map((u) => [u.id, u.name, u.status, u.plan, u.verification, String(u.completion), u.joined])]) // no contact details in exports
    ctx.log('export.users', `${rows.length} rows`, String(b.reason))
    return { download_url: `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`, expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), rows: rows.length }
  }
  return NOT_HANDLED
}

/** Narrow access to the user store for other mock modules (reports). */
export type MockUser = U
export const userStore = {
  all: () => users,
  get: (id: string) => users.find((u) => u.id === id),
  canSee: (a: Actor, u: U) => visible(a, u),
  warn: (u: U) => { u.warnings++ },
  suspend: (u: U, days: number, by: { id: string; name: string }, reason: string) => { u.status = 'suspended'; u.suspendedUntil = new Date(Date.now() + days * day).toISOString(); addSanction(u, 'suspension', days, by, reason) },
  restore: (u: U) => { u.status = 'active'; u.suspendedUntil = null },
  remove: (u: U) => { u.status = 'deleted' },
  setPlan: (u: U, plan: 'free' | 'premium') => { u.plan = plan },
  setField: (u: U, field: 'name' | 'city', value: string) => { u[field] = value },
  maxDays: maxSuspendDays,
}

export const moderationStore = {
  bio: bioText,
  setPhoto: (userId: string, photoId: string, v: 'pending' | 'approved' | 'rejected') => { photoMod.set(`${userId}:${photoId}`, v) },
  setBio: (userId: string, v: 'pending' | 'approved' | 'rejected') => { bioMod.set(userId, v) },
  unverify: (u: U) => { u.verification = 'unverified' },
}

export const enforcementStore = { sanctions, appeals, staffName: STAFF_NAME, nextAppealId: () => `A-${appealSeq++}` }
;(() => { // seed: every suspended or banned member gets a matching sanction; some have appeals waiting
  let ks = 0, kb = 0
  for (const u of users) {
    if (u.status === 'suspended') {
      const issuer = (['u2', 'u5', 'u1'] as const)[ks % 3]!
      const started = Date.now() - ((u.n % 4) + 1) * day
      const sanction: Sanction = { id: `S-${sanctionSeq++}`, userId: u.id, type: 'suspension', reason: SUSP_REASONS[ks % SUSP_REASONS.length]!, issuedBy: { id: issuer, name: STAFF_NAME[issuer]! }, startedAt: started, expiresAt: new Date(u.suspendedUntil!).getTime(), status: 'active', endedAt: null, endNote: '' }
      sanctions.push(sanction)
      if (ks % 2 === 0) appeals.push({ id: `A-${appealSeq++}`, sanctionId: sanction.id, userId: u.id, message: APPEAL_TEXT[ks % APPEAL_TEXT.length]!, submittedAt: Date.now() - (3 + ks * 5) * 3_600_000, status: 'pending', decidedBy: null, decidedAt: null, decisionReason: '' })
      ks++
    } else if (u.status === 'banned') {
      const issuer = (['u1', 'u4'] as const)[kb % 2]!
      const sanction: Sanction = { id: `S-${sanctionSeq++}`, userId: u.id, type: 'ban', reason: BAN_REASONS[kb % BAN_REASONS.length]!, issuedBy: { id: issuer, name: STAFF_NAME[issuer]! }, startedAt: Date.now() - (5 + kb * 3) * day, expiresAt: null, status: 'active', endedAt: null, endNote: '' }
      sanctions.push(sanction)
      appeals.push({ id: `A-${appealSeq++}`, sanctionId: sanction.id, userId: u.id, message: APPEAL_TEXT[(kb + 1) % APPEAL_TEXT.length]!, submittedAt: Date.now() - (30 + kb * 9) * 3_600_000, status: 'pending', decidedBy: null, decidedAt: null, decisionReason: '' })
      kb++
    }
  }
  const first = appeals.find((a) => a.status === 'pending' && sanctions.find((s) => s.id === a.sanctionId)!.type === 'suspension' && a.userId !== appeals[0]?.userId) // one already-decided example
  if (first) { first.status = 'upheld'; first.decidedBy = { id: 'u4', name: 'Rohit Verma' }; first.decidedAt = Date.now() - 2 * 3_600_000; first.decisionReason = 'The messages clearly broke the rules.' }
})()
