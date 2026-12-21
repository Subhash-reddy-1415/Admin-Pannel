/**
 * DEV ONLY: mock payments. A payment's status only changes when Razorpay confirms it (a verified webhook),
 * never because someone clicked a button. Refunds stay "pending" until their webhook arrives.
 */
import { toCsv } from './csv'
import { billingStore } from './mock-billing'
import { NOT_HANDLED, userStore, type Ctx } from './mock-users'

const day = 86_400_000
const hour = 3_600_000
const WEBHOOK_DELAY_MS = 15_000 // how long a refund stays pending before its webhook "arrives"
const STUCK_AFTER_MS = hour // no confirmation after this long needs attention
const METHODS = ['UPI', 'Card', 'Netbanking'] as const

interface Refund { id: string; amount: number; status: 'pending' | 'processed'; createdAt: number; processedAt: number | null; reason: string; by: string }
interface Pay {
  id: string; orderId: string; userId: string; planId: string; amount: number; status: 'created' | 'captured' | 'failed'; truth: 'captured' | 'failed'
  method: (typeof METHODS)[number]; createdAt: number; webhookAt: number | null; failureReason: string; invoiceNo: string | null; refunds: Refund[]
}

const alnum = (seed: number, len: number) => { let x = seed * 2654435761 % 4294967296, out = ''; const set = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'; for (let i = 0; i < len; i++) { x = (x * 1103515245 + 12345) % 2147483648; out += set[x % set.length] } return out }
let seq = 0
let invoiceSeq = 1
const payId = () => `pay_${alnum(++seq + 100, 14)}`
const nextInvoice = () => `INV-2026-${String(invoiceSeq++).padStart(4, '0')}`

const payments: Pay[] = []
;(() => {
  for (const s of billingStore.subs()) {
    const refundedFull = s.startedAt < Date.now() - 100 * day // older ones: a couple were refunded
    payments.push({ id: payId(), orderId: `order_${alnum(seq + 300, 14)}`, userId: s.userId, planId: s.planId, amount: s.pricePaid, status: 'captured', truth: 'captured', method: METHODS[seq % 3]!, createdAt: s.startedAt, webhookAt: s.startedAt + 8_000, failureReason: '', invoiceNo: nextInvoice(), refunds: [] })
    const last = payments[payments.length - 1]!
    if (refundedFull && seq % 2 === 0) last.refunds.push({ id: `rfnd_${alnum(seq + 500, 14)}`, amount: last.amount, status: 'processed', createdAt: last.createdAt + 2 * day, processedAt: last.createdAt + 2 * day + 20_000, reason: 'Duplicate payment', by: 'Asha Rao' })
    else if (refundedFull) last.refunds.push({ id: `rfnd_${alnum(seq + 500, 14)}`, amount: 500, status: 'processed', createdAt: last.createdAt + 3 * day, processedAt: last.createdAt + 3 * day + 20_000, reason: 'Goodwill after a service problem', by: 'Rohit Verma' })
  }
  const free = userStore.all().filter((u) => u.plan === 'free' && u.status === 'active')
  const gold = 'plan_gold', plans = billingStore.plans()
  const price = (id: string) => plans.find((p) => p.id === id)!.priceInr
  free.slice(10, 13).forEach((u, i) => payments.push({ id: payId(), orderId: `order_${alnum(seq + 300, 14)}`, userId: u.id, planId: gold, amount: price(gold), status: 'failed', truth: 'failed', method: METHODS[i % 3]!, createdAt: Date.now() - (3 + i) * day, webhookAt: Date.now() - (3 + i) * day + 5_000, failureReason: 'The bank declined the payment', invoiceNo: null, refunds: [] }))
  free.slice(20, 24).forEach((u, i) => payments.push({ id: payId(), orderId: `order_${alnum(seq + 300, 14)}`, userId: u.id, planId: i % 2 ? 'plan_silver' : gold, amount: price(i % 2 ? 'plan_silver' : gold), status: 'created', truth: i < 2 ? 'captured' : 'failed', method: METHODS[i % 3]!, createdAt: Date.now() - (2 + i * 1.5) * hour, webhookAt: null, failureReason: '', invoiceNo: null, refunds: [] })) // the webhook never arrived
})()

const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString())
const settle = (p: Pay) => { for (const r of p.refunds) if (r.status === 'pending' && Date.now() >= r.createdAt + WEBHOOK_DELAY_MS) { r.status = 'processed'; r.processedAt = r.createdAt + WEBHOOK_DELAY_MS; p.webhookAt = r.processedAt } }
const refundedOf = (p: Pay) => p.refunds.filter((r) => r.status === 'processed').reduce((n, r) => n + r.amount, 0)
const committed = (p: Pay) => p.refunds.reduce((n, r) => n + r.amount, 0) // processed plus pending
const statusOf = (p: Pay): 'paid' | 'pending' | 'failed' | 'refunded' | 'partially_refunded' => {
  if (p.status === 'created') return 'pending'
  if (p.status === 'failed') return 'failed'
  const r = refundedOf(p)
  return r >= p.amount ? 'refunded' : r > 0 ? 'partially_refunded' : 'paid'
}
const stuck = (p: Pay) => p.status === 'created' && Date.now() - p.createdAt > STUCK_AFTER_MS

export function paymentsForUser(userId: string) {
  return payments.filter((p) => p.userId === userId).map((p) => { settle(p); return { id: p.id, plan: billingStore.planName(p.planId), amount: p.amount, status: statusOf(p), created_at: iso(p.createdAt)! } })
}

const idempotent = new Map<string, unknown>()

export function handlePayments(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  const isPay = route === '/payments' || route.startsWith('/payments/') || (route === '/exports' && b.kind === 'payments')
  if (!isPay) return NOT_HANDLED
  const { user, fail } = ctx
  if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
  let m: RegExpMatchArray | null
  const find = (id: string) => { const x = payments.find((q) => q.id === id); if (!x) throw fail(404, 'NOT_FOUND', 'Not found'); settle(x); return x }
  const item = (x: Pay) => {
    const u = userStore.get(x.userId)!
    return {
      id: x.id, order_id: x.orderId, user: { id: u.id, name: u.name }, plan: { id: x.planId, name: billingStore.planName(x.planId) }, amount_inr: x.amount, refunded_inr: refundedOf(x),
      status: statusOf(x), refund_pending: x.refunds.some((r) => r.status === 'pending'), method: x.method, created_at: iso(x.createdAt), webhook_verified_at: iso(x.webhookAt),
      waiting_too_long: stuck(x), invoice_no: x.invoiceNo, failure_reason: x.failureReason || null,
    }
  }
  const filtered = (q: URLSearchParams) => {
    const st = q.get('status'), view = q.get('view'), plan = q.get('plan'), from = q.get('from'), to = q.get('to'), text = (q.get('q') ?? '').toLowerCase()
    return payments.filter((x) => { settle(x); return true }).filter((x) => userStore.get(x.userId)!.status !== 'deleted')
      .filter((x) => (!st || (st === 'refunded' ? ['refunded', 'partially_refunded'].includes(statusOf(x)) : statusOf(x) === st)) && (view !== 'waiting' || stuck(x)) && (!plan || x.planId === plan)
        && (!from || iso(x.createdAt)!.slice(0, 10) >= from) && (!to || iso(x.createdAt)!.slice(0, 10) <= to)
        && (!text || `${x.id} ${x.orderId} ${userStore.get(x.userId)!.name} ${x.userId}`.toLowerCase().includes(text)))
  }

  if (method === 'GET' && route === '/payments') {
    const rows = filtered(p)
    const out = ctx.page(rows.map(item), p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return typeof v === 'number' ? v : String(v ?? '').toLowerCase() }, '-created_at')
    return { ...out, summary: { collected_inr: rows.filter((x) => x.status === 'captured').reduce((n, x) => n + x.amount, 0), refunded_inr: rows.reduce((n, x) => n + refundedOf(x), 0), waiting: rows.filter(stuck).length } }
  }
  if (method === 'POST' && route === '/payments/reconcile') { // compare with Razorpay and fix payments whose webhook never arrived
    const fixed = payments.filter(stuck).map((x) => {
      const to = x.truth
      x.status = to; x.webhookAt = Date.now()
      if (to === 'captured') { x.invoiceNo = nextInvoice(); billingStore.addPurchase(x.userId, x.planId, x.amount, Date.now()) } else x.failureReason = 'The bank declined the payment'
      return { id: x.id, from: 'pending', to: to === 'captured' ? 'paid' : 'failed' }
    })
    ctx.log('payment.reconcile', 'payments', `Checked ${payments.length}, fixed ${fixed.length}. ${b.reason ?? ''}`)
    return { checked: payments.length, matched: payments.length - fixed.length, fixed }
  }
  if (method === 'POST' && route === '/exports') {
    ctx.needReason(b); ctx.needTotp(b)
    const f = (b.filters ?? {}) as Record<string, string>
    const rows = filtered(new URLSearchParams(Object.entries(f).filter(([, v]) => v)))
    const csv = toCsv([['Razorpay payment ID', 'Order ID', 'Member ID', 'Plan', 'Amount (INR)', 'Status', 'Method', 'Created (UTC)', 'Refunded (INR)', 'Invoice'], ...rows.map((x) => [x.id, x.orderId, x.userId, billingStore.planName(x.planId), String(x.amount), statusOf(x), x.method, iso(x.createdAt)!, String(refundedOf(x)), x.invoiceNo ?? ''])]) // no contact details
    ctx.log('export.payments', `${rows.length} rows`, String(b.reason))
    return { download_url: `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`, expires_at: iso(Date.now() + 10 * 60_000), rows: rows.length }
  }
  if (method === 'GET' && (m = route.match(/^\/payments\/([^/]+)$/))) {
    const x = find(m[1]!), u = userStore.get(x.userId)!
    return {
      ...item(x), captured_at: x.status === 'captured' ? iso(x.createdAt + 8_000) : null,
      refunds: x.refunds.map((r) => ({ id: r.id, amount_inr: r.amount, status: r.status, created_at: iso(r.createdAt), processed_at: iso(r.processedAt), reason: r.reason, by: r.by })).sort((a, c) => (a.created_at! < c.created_at! ? 1 : -1)),
      invoice: x.invoiceNo ? { number: x.invoiceNo, issued_at: iso(x.createdAt + 8_000), billed_to: u.name, description: `${billingStore.planName(x.planId)} plan`, amount_inr: x.amount } : null,
      refundable_inr: x.status === 'captured' ? x.amount - committed(x) : 0,
    }
  }
  if (method === 'POST' && (m = route.match(/^\/payments\/([^/]+)\/refund$/))) {
    if (ctx.idempotencyKey && idempotent.has(`${m[1]}:${ctx.idempotencyKey}`)) return idempotent.get(`${m[1]}:${ctx.idempotencyKey}`) // the same request again never refunds twice
    const x = find(m[1]!)
    if (x.status !== 'captured') throw fail(409, 'NOT_REFUNDABLE', 'Only paid payments can be refunded')
    const left = x.amount - committed(x), amount = b.amount === undefined || b.amount === '' ? left : Number(b.amount)
    if (!Number.isInteger(amount) || amount < 1 || amount > left) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { amount: left > 0 ? `Enter a whole amount from ₹1 to ₹${left}` : 'Nothing is left to refund' })
    ctx.needReason(b); ctx.needTotp(b)
    const r: Refund = { id: `rfnd_${alnum(seq++ + 700, 14)}`, amount, status: 'pending', createdAt: Date.now(), processedAt: null, reason: String(b.reason), by: user.name }
    x.refunds.push(r)
    ctx.log('payment.refund', `payment:${x.id}`, `₹${amount} of ₹${x.amount}. ${b.reason}`)
    const out = { refund_id: r.id, status: 'pending', amount_inr: amount }
    if (ctx.idempotencyKey) idempotent.set(`${m[1]}:${ctx.idempotencyKey}`, out)
    return out
  }
  return NOT_HANDLED
}
