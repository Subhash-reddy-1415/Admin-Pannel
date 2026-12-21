/** DEV ONLY: mock content-moderation queue (pending photos, bio text, fake-profile flags). */
import { moderationStore, NOT_HANDLED, userStore, type Ctx } from './mock-users'

type Type = 'photo' | 'bio' | 'fake_flag'
interface M { id: string; type: Type; userId: string; submittedAt: number; status: 'pending' | 'approved' | 'rejected'; photoId?: string }
const SIGNALS = ['Photo also appears on 2 other profiles', 'Phone number linked to 3 accounts', 'Profile created and completed in under 5 minutes', 'Age differs from the age on the ID document', 'Many messages sent to unrelated members']
const LABEL: Record<Type, string> = { photo: 'photo', bio: 'bio text', fake_flag: 'fake-profile flag' }
const MAX_BULK = 50

const items: M[] = []
;(() => {
  const minute = 60_000
  let seq = 0
  for (const u of userStore.all()) {
    const when = (k: number) => Date.now() - (((u.n * 53) + k * 311) % 4000 + 20) * minute
    if (u.n % 3 === 0) { items.push({ id: '', type: 'photo', userId: u.id, submittedAt: when(1), status: 'pending', photoId: 'ph1' }); moderationStore.setPhoto(u.id, 'ph1', 'pending') }
    if (u.n % 4 === 1) { items.push({ id: '', type: 'bio', userId: u.id, submittedAt: when(2), status: 'pending' }); moderationStore.setBio(u.id, 'pending') }
    if (u.n % 7 === 3) items.push({ id: '', type: 'fake_flag', userId: u.id, submittedAt: when(3), status: 'pending' })
  }
  items.sort((a, b) => a.submittedAt - b.submittedAt).forEach((m) => { m.id = `M-${7000 + seq++}` })
})()

export function handleModeration(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  const { user, fail } = ctx
  const view = (m: M) => {
    const u = userStore.get(m.userId)!
    return {
      id: m.id, type: m.type, submitted_at: new Date(m.submittedAt).toISOString(),
      user: { id: u.id, name: u.name, age: u.age, city: u.city, tenant: ctx.tenantName(u.tenantId) },
      ...(m.type === 'photo' ? { photo: { media_id: m.photoId!, label: 'Profile photo' } } : {}),
      ...(m.type === 'bio' ? { bio: { text: moderationStore.bio(u) } } : {}),
      ...(m.type === 'fake_flag' ? { signals: [SIGNALS[u.n % 5]!, SIGNALS[(u.n + 2) % 5]!] } : {}),
    }
  }
  const inScope = (m: M) => userStore.canSee(user, userStore.get(m.userId)!)

  if (method === 'GET' && route === '/moderation/items') {
    const type = p.get('type')
    const rows = items.filter((m) => m.status === 'pending' && inScope(m) && (!type || m.type === type)).map(view)
    return ctx.page(rows, p, (r, k) => String((r as unknown as Record<string, unknown>)[k] ?? ''), 'submitted_at') // oldest first
  }
  if (method === 'POST' && route === '/moderation/decisions') {
    const ids = Array.isArray(b.ids) ? (b.ids as unknown[]).map(String) : []
    const decision = String(b.decision)
    if (ids.length < 1 || ids.length > MAX_BULK) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { ids: `Choose between 1 and ${MAX_BULK} items` })
    if (decision !== 'approve' && decision !== 'reject') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { decision: 'Choose approve or reject' })
    if (decision === 'reject') {
      if (ids.length !== 1) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { decision: 'Reject one item at a time' }) // only approval can be done in bulk
      ctx.needReason(b)
    }
    const note = decision === 'reject' ? `${b.reason_code ? `${b.reason_code}: ` : ''}${b.reason}` : String(b.reason ?? '')
    const results = ids.map((id) => {
      const m = items.find((x) => x.id === id)
      if (!m || !inScope(m)) return { id, ok: false, error: 'Not found' }
      if (m.status !== 'pending') return { id, ok: false, error: 'Already handled by another reviewer' }
      if (m.type === 'fake_flag' && ids.length > 1) return { id, ok: false, error: 'Fake-profile flags need an individual decision' }
      const u = userStore.get(m.userId)!, st = decision === 'approve' ? 'approved' : 'rejected'
      m.status = st
      if (m.type === 'photo') moderationStore.setPhoto(u.id, m.photoId!, st)
      if (m.type === 'bio') moderationStore.setBio(u.id, st)
      if (m.type === 'fake_flag' && st === 'rejected') moderationStore.unverify(u) // confirmed fake: the member must verify again
      ctx.log(`moderation.${decision}`, `user:${u.id}`, `${LABEL[m.type]}${note ? `. ${note}` : ''}`)
      return { id, ok: true }
    })
    if (ids.length === 1 && !results[0]!.ok) throw fail(409, 'ALREADY_HANDLED', results[0]!.error!)
    return { results }
  }
  return NOT_HANDLED
}
