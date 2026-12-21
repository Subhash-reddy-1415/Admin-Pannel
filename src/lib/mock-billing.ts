/** DEV ONLY: mock plans and subscriptions. A price change never alters running subscriptions (documentation). */
import { NOT_HANDLED, userStore, type Ctx } from './mock-users'

const day = 86_400_000
const MONTHS = [1, 3, 6, 12]
const LIMITS = { interests_per_day: [1, 200], contact_views_per_month: [0, 500], boosts_per_month: [0, 20] } as const
type LimitKey = keyof typeof LIMITS

interface Plan { id: string; name: string; description: string; priceInr: number; months: number; limits: Record<LimitKey, number>; status: 'active' | 'retired'; version: number; createdAt: number }
interface Sub { id: string; userId: string; planId: string; source: 'purchase' | 'grant'; grantedBy: string | null; pricePaid: number; startedAt: number; endsAt: number }

const plan = (id: string, name: string, description: string, priceInr: number, months: number, i: number, c: number, b: number, status: Plan['status'] = 'active'): Plan =>
  ({ id, name, description, priceInr, months, limits: { interests_per_day: i, contact_views_per_month: c, boosts_per_month: b }, status, version: 1, createdAt: Date.now() - 400 * day })
const plans: Plan[] = [
  plan('plan_silver', 'Silver', 'A first month with more interests and contact views.', 999, 1, 25, 10, 0),
  plan('plan_gold', 'Gold', 'Three months of regular use.', 1999, 3, 50, 40, 1),
  plan('plan_gold_plus', 'Gold Plus', 'Six months with profile boosts.', 3999, 6, 80, 90, 3),
  plan('plan_platinum', 'Platinum', 'A full year with the highest limits.', 5999, 12, 120, 200, 6),
  plan('plan_festival_2025', 'Festival offer 2025', 'Limited festival season offer.', 1499, 3, 50, 40, 1, 'retired'),
]
const subs: Sub[] = []
let subSeq = 9000
;(() => {
  const active = plans.slice(0, 4)
  for (const u of userStore.all().filter((x) => x.plan === 'premium')) {
    const p = active[u.n % 4]!, dur = p.months * 30
    const bought = p.id === 'plan_gold' && u.n % 3 === 0 ? 1799 : p.priceInr // some bought Gold before its price went up
    const started = Date.now() - ((u.n * 7) % (dur - 5)) * day // always at least 5 days left
    subs.push({ id: `sub_${subSeq++}`, userId: u.id, planId: p.id, source: 'purchase', grantedBy: null, pricePaid: bought, startedAt: started, endsAt: started + dur * day })
  }
  const free = userStore.all().filter((x) => x.plan === 'free' && x.status === 'active').slice(0, 6)
  free.forEach((u, i) => { const p = plans[i % 2]!; const started = Date.now() - (120 + i * 20) * day; subs.push({ id: `sub_${subSeq++}`, userId: u.id, planId: p.id, source: 'purchase', grantedBy: null, pricePaid: p.priceInr, startedAt: started, endsAt: started + p.months * 30 * day }) })
})()

const iso = (t: number) => new Date(t).toISOString()
const isActive = (s: Sub) => s.endsAt > Date.now()

export function handleBilling(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  if (!(route === '/plans' || route.startsWith('/plans/') || route === '/subscriptions')) return NOT_HANDLED
  const { user, fail } = ctx
  if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
  let m: RegExpMatchArray | null
  const find = (id: string) => { const x = plans.find((q) => q.id === id); if (!x) throw fail(404, 'NOT_FOUND', 'Not found'); return x }
  const view = (x: Plan) => ({ id: x.id, name: x.name, description: x.description, price_inr: x.priceInr, duration_months: x.months, limits: x.limits, status: x.status, version: x.version, created_at: iso(x.createdAt), active_subscribers: subs.filter((s) => s.planId === x.id && isActive(s) && userStore.get(s.userId)!.status !== 'deleted').length })
  const nameOf = (id: string) => plans.find((q) => q.id === id)!.name

  const validate = (v: Record<string, unknown>, selfId?: string) => {
    const e: Record<string, string> = {}
    const name = String(v.name ?? '').trim()
    if (name.length < 2 || name.length > 40) e.name = 'Use 2 to 40 characters'
    else if (plans.some((q) => q.id !== selfId && q.name.toLowerCase() === name.toLowerCase())) e.name = 'A plan with this name already exists'
    if (String(v.description ?? '').length > 140) e.description = 'Keep it under 140 characters'
    const price = Number(v.price_inr)
    if (!Number.isInteger(price) || price < 1 || price > 100_000) e.price_inr = 'Enter a price between ₹1 and ₹1,00,000'
    if (!MONTHS.includes(Number(v.duration_months))) e.duration_months = 'Choose 1, 3, 6 or 12 months'
    const lim = (v.limits ?? {}) as Record<string, unknown>
    for (const k of Object.keys(LIMITS) as LimitKey[]) { const n = Number(lim[k]), [lo, hi] = LIMITS[k]; if (!Number.isInteger(n) || n < lo || n > hi) e[k] = `Enter a whole number from ${lo} to ${hi}` }
    if (Object.keys(e).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', e)
    return { name, description: String(v.description ?? '').trim(), price, months: Number(v.duration_months), limits: { interests_per_day: Number(lim.interests_per_day), contact_views_per_month: Number(lim.contact_views_per_month), boosts_per_month: Number(lim.boosts_per_month) } }
  }

  if (method === 'GET' && route === '/plans') {
    const st = p.get('status')
    return ctx.page(plans.filter((x) => !st || x.status === st).map(view), p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return typeof v === 'number' ? v : String(v ?? '').toLowerCase() }, 'price_inr')
  }
  if (method === 'POST' && route === '/plans') {
    const v = validate(b)
    const created: Plan = { id: `plan_${v.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${plans.length + 1}`, ...v, priceInr: v.price, months: v.months, status: 'active', version: 1, createdAt: Date.now() }
    plans.push(created); ctx.log('plan.create', `plan:${created.id}`, `${created.name}, ₹${created.priceInr} for ${created.months} months. ${b.reason ?? ''}`)
    return view(created)
  }
  if (method === 'PATCH' && (m = route.match(/^\/plans\/([^/]+)$/))) {
    const x = find(m[1]!), action = b.action ? String(b.action) : 'edit'
    if (ctx.ifMatch !== undefined && ctx.ifMatch !== String(x.version)) throw fail(409, 'CONFLICT', 'This plan was changed by someone else. Reload to see the latest version.') // no silent overwrites
    if (action === 'retire') {
      if (x.status === 'retired') throw fail(409, 'ALREADY_HANDLED', 'This plan is already retired')
      ctx.needReason(b); x.status = 'retired'; x.version++; ctx.log('plan.retire', `plan:${x.id}`, `${x.name}. ${b.reason}`)
    } else if (action === 'reactivate') {
      if (x.status === 'active') throw fail(409, 'ALREADY_HANDLED', 'This plan is already active')
      x.status = 'active'; x.version++; ctx.log('plan.reactivate', `plan:${x.id}`, `${x.name}. ${b.reason ?? ''}`)
    } else {
      if (x.status === 'retired') throw fail(409, 'RETIRED', 'This plan is retired. Reactivate it to edit.')
      const v = validate(b, x.id)
      const priceChanged = v.price !== x.priceInr
      if (priceChanged) ctx.needReason(b) // price changes are explained in the audit log
      const was = x.priceInr
      Object.assign(x, { name: v.name, description: v.description, priceInr: v.price, months: v.months, limits: v.limits }); x.version++
      ctx.log('plan.edit', `plan:${x.id}`, `${x.name}${priceChanged ? `, price ₹${was} to ₹${x.priceInr}` : ''}. ${b.reason ?? ''}`) // running subscriptions keep the price they were bought at
    }
    return view(x)
  }
  if (method === 'GET' && route === '/subscriptions') {
    const st = p.get('status') ?? 'active', plan = p.get('plan'), source = p.get('source')
    const rows = subs.filter((s) => userStore.get(s.userId)!.status !== 'deleted' && (st === 'ended' ? !isActive(s) : isActive(s)) && (!plan || s.planId === plan) && (!source || s.source === source)).map((s) => {
      const u = userStore.get(s.userId)!
      return { id: s.id, user: { id: u.id, name: u.name }, plan: { id: s.planId, name: nameOf(s.planId) }, source: s.source, granted_by: s.grantedBy, price_paid_inr: s.pricePaid, started_at: iso(s.startedAt), ends_at: iso(s.endsAt) }
    })
    return ctx.page(rows, p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return typeof v === 'number' ? v : String(v ?? '').toLowerCase() }, st === 'ended' ? '-ends_at' : 'ends_at')
  }
  if (method === 'POST' && route === '/subscriptions') { // grant a plan without payment
    const u = userStore.get(String(b.user_id ?? '')), x = plans.find((q) => q.id === b.plan_id)
    if (!u || u.status === 'deleted') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { user_id: 'No member with this ID' })
    if (!x || x.status !== 'active') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { plan_id: 'Choose an active plan' })
    if (u.status === 'banned') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { user_id: 'This member is banned' })
    ctx.needReason(b)
    if (subs.some((s) => s.userId === u.id && isActive(s))) throw fail(409, 'ALREADY_SUBSCRIBED', 'This member already has an active plan')
    const s: Sub = { id: `sub_${subSeq++}`, userId: u.id, planId: x.id, source: 'grant', grantedBy: user.name, pricePaid: 0, startedAt: Date.now(), endsAt: Date.now() + x.months * 30 * day }
    subs.push(s); userStore.setPlan(u, 'premium'); ctx.log('plan.grant', `user:${u.id}`, `${x.name} for ${x.months} months. ${b.reason}`)
    return { id: s.id }
  }
  return NOT_HANDLED
}

/** Narrow access for the payments mock: purchases create subscriptions the same way the real backend would. */
export const billingStore = {
  plans: () => plans.map((x) => ({ id: x.id, name: x.name, priceInr: x.priceInr })),
  subs: () => subs.filter((x) => x.source === 'purchase').map((x) => ({ userId: x.userId, planId: x.planId, pricePaid: x.pricePaid, startedAt: x.startedAt })),
  planName: (id: string) => plans.find((q) => q.id === id)?.name ?? 'Plan',
  addPurchase: (userId: string, planId: string, pricePaid: number, at: number) => {
    const x = plans.find((q) => q.id === planId)!
    subs.push({ id: `sub_${subSeq++}`, userId, planId, source: 'purchase', grantedBy: null, pricePaid, startedAt: at, endsAt: at + x.months * 30 * day })
    userStore.setPlan(userStore.get(userId)!, 'premium')
  },
}
