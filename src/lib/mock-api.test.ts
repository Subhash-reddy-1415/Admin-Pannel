import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api-client'
import { DEMO_PASSWORD, DEMO_TOTP } from './demo'
import { mockRequest } from './mock-api'

const call = <T = any>(m: string, p: string, b?: unknown, o?: { ifMatch?: string; idempotencyKey?: string }) => mockRequest<T>(m, p, b, o)
async function signIn(email: string) {
  const l = await call('POST', '/auth/login', { email, password: DEMO_PASSWORD })
  return call('POST', '/auth/mfa/verify', { mfa_token: l.mfa_token, code: DEMO_TOTP })
}
const status = async (p: Promise<unknown>) => p.then(() => 0, (e: unknown) => (e instanceof ApiError ? e.status : -1))
const T = 30_000

beforeAll(() => { (globalThis as any).location = { origin: 'http://localhost:5173' } })

describe('mock backend rules from the documentation', () => {
  it('Moderator cannot open Staff, SuperAdmin can', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('GET', '/staff'))).toBe(403)
    await signIn('superadmin@example.com')
    expect(await status(call('GET', '/staff'))).toBe(0)
  }, T)

  it('audit logs are scoped by role and tenant', async () => {
    await signIn('superadmin@example.com')
    const all = await call('GET', '/audit-logs?page_size=100')
    await signIn('moderator@example.com')
    const own = await call('GET', '/audit-logs?page_size=100')
    expect(own.items.every((r: any) => r.actor === 'Kiran Kumar')).toBe(true)
    await signIn('tenant@example.com')
    const tenant = await call('GET', '/audit-logs?page_size=100')
    expect(tenant.total).toBeLessThan(all.total)
    expect(await status(call('POST', '/exports', { reason: 'Quarterly review', totp: DEMO_TOTP, filters: {} }))).toBe(403)
  }, T)

  it('role change needs a fresh code and a reason, and never your own role', async () => {
    await signIn('superadmin@example.com')
    expect(await status(call('PATCH', '/staff/u5', { role: 'superadmin', reason: 'Promote for cover', totp: '000000' }))).toBe(422)
    expect(await status(call('PATCH', '/staff/u5', { role: 'superadmin', reason: '', totp: DEMO_TOTP }))).toBe(422)
    expect(await status(call('PATCH', '/staff/u1', { role: 'moderator', reason: 'Testing self change', totp: DEMO_TOTP }))).toBe(422)
  }, T)

  it('you cannot disable your own account', async () => {
    await signIn('superadmin@example.com')
    expect(await status(call('POST', '/staff/u1/disable', { reason: 'Testing self disable' }))).toBe(422)
  }, T)

  it('disabling a staff account ends its session at once', async () => {
    await signIn('moderator@example.com')
    await signIn('superadmin@example.com')
    await call('POST', '/staff/u2/disable', { reason: 'Policy violation' })
    await call('POST', '/auth/logout')
    const l = await status(call('POST', '/auth/login', { email: 'moderator@example.com', password: DEMO_PASSWORD }))
    expect(l).toBe(401)
    await signIn('superadmin@example.com')
    await call('POST', '/staff/u2/enable', { reason: 'Reinstated after review' })
  }, T)

  it('invite flow: single-use link, 12-character password, recovery codes, then sign-in works', async () => {
    expect((await call('GET', '/auth/invite/demo-invite')).email).toBe('naveen.babu@example.com')
    expect(await status(call('POST', '/auth/invite/accept', { token: 'demo-invite', password: 'short' }))).toBe(422)
    const e = await call('POST', '/auth/invite/accept', { token: 'demo-invite', password: 'a-long-password-1' })
    expect(await status(call('GET', '/auth/invite/demo-invite'))).toBe(404) // single use
    expect(await status(call('POST', '/auth/mfa/enrol', { enrolment_token: e.enrolment_token, code: '111111' }))).toBe(422)
    const r = await call('POST', '/auth/mfa/enrol', { enrolment_token: e.enrolment_token, code: DEMO_TOTP })
    expect(r.recovery_codes).toHaveLength(8)
    const l = await call('POST', '/auth/login', { email: 'naveen.babu@example.com', password: 'a-long-password-1' })
    expect(l.mfa_required).toBe(true)
  }, T)

  it('forgot-password answers the same for unknown accounts, and export neutralises formulas', async () => {
    expect(await call('POST', '/auth/password/forgot', { email: 'nobody@example.com' })).toEqual({})
    await signIn('superadmin@example.com')
    const x = await call('POST', '/exports', { reason: 'Quarterly review', totp: DEMO_TOTP, filters: {} })
    expect(decodeURIComponent(x.download_url)).toContain('Time (UTC),Actor')
  }, T)

  it('users: contact details are masked in lists and details, and a Tenant Moderator only sees their tenant', async () => {
    await signIn('superadmin@example.com')
    const all = await call('GET', '/users?page_size=100')
    expect(all.items[0].phone_masked).toMatch(/^•+\d{4}$/)
    expect((await call('GET', '/users/U-10400')).contact.phone).toMatch(/^•+\d{4}$/)
    await signIn('tenant@example.com') // Hyderabad tenant (t1)
    const mine = await call('GET', '/users?page_size=100')
    expect(mine.total).toBeGreaterThan(0)
    expect(mine.total).toBeLessThan(all.total)
    expect(mine.items.every((r: any) => r.tenant?.id === 't1')).toBe(true)
    expect(await status(call('GET', '/users/U-10401'))).toBe(404) // another tenant's record looks missing
  }, T)

  it('users: contact reveal is SuperAdmin only, needs a reason and is logged', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('POST', '/users/U-10400/reveal', { reason: 'Checking a report' }))).toBe(403)
    await signIn('superadmin@example.com')
    expect(await status(call('POST', '/users/U-10400/reveal', { reason: '' }))).toBe(422)
    expect((await call('POST', '/users/U-10400/reveal', { reason: 'Identity check for grievance' })).phone).toContain('+91')
    const log = await call('GET', '/audit-logs?action=user.reveal&q=grievance')
    expect(log.total).toBeGreaterThan(0)
  }, T)

  it('users: suspension limits follow the role, bans are SuperAdmin only with a fresh code', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('POST', '/users/U-10402/actions', { type: 'suspend', days: 31, reason: 'Repeated abuse' }))).toBe(422)
    expect(await status(call('POST', '/users/U-10402/actions', { type: 'ban', reason: 'Repeated abuse', totp: DEMO_TOTP }))).toBe(403)
    expect(await status(call('POST', '/users/U-10402/actions', { type: 'recommend_ban', reason: 'Repeated abuse' }))).toBe(0)
    await signIn('tenant@example.com')
    expect(await status(call('POST', '/users/U-10405/actions', { type: 'suspend', days: 8, reason: 'Repeated abuse' }))).toBe(422)
    expect(await status(call('POST', '/users/U-10405/actions', { type: 'suspend', days: 7, reason: 'Repeated abuse' }))).toBe(0)
    expect(await status(call('POST', '/users/U-10405/actions', { type: 'recommend_ban', reason: 'Repeated abuse' }))).toBe(403)
    await signIn('superadmin@example.com')
    expect(await status(call('POST', '/users/U-10402/actions', { type: 'ban', reason: 'Repeated abuse', totp: '000000' }))).toBe(422)
    expect(await status(call('POST', '/users/U-10402/actions', { type: 'delete', reason: 'Requested by member', totp: '000000' }))).toBe(422)
    expect(await status(call('POST', '/users/U-10402/actions', { type: 'ban', reason: 'Repeated abuse', totp: DEMO_TOTP }))).toBe(0)
    expect((await call('GET', '/users/U-10402')).status).toBe('banned')
  }, T)

  it('users: payments are for SuperAdmin only, and exports leave out contact details', async () => {
    await signIn('superadmin@example.com')
    const pricey = (await call('GET', '/users?plan=premium&page_size=1')).items[0].id
    expect((await call('GET', `/users/${pricey}`)).payments).toBeDefined()
    const x = await call('POST', '/exports', { kind: 'users', reason: 'Quarterly review', totp: DEMO_TOTP, filters: {} })
    expect(decodeURIComponent(x.download_url)).not.toMatch(/@example\.com|900\d{6}/)
    await signIn('moderator@example.com')
    expect((await call('GET', `/users/${pricey}`)).payments).toBeUndefined()
  }, T)

  it('verification: oldest first, one reviewer at a time, decisions need the claim', async () => {
    await signIn('moderator@example.com')
    const q = await call('GET', '/verifications?page_size=100')
    const times = q.items.map((r: any) => r.submitted_at)
    expect(times).toEqual([...times].sort())
    const locked = q.items.find((r: any) => r.claimed_by && !r.mine)
    expect(locked).toBeDefined()
    expect(await status(call('POST', `/verifications/${locked.id}/claim`))).toBe(409)
    expect(await status(call('POST', `/verifications/${locked.id}/decision`, { decision: 'approve' }))).toBe(409)
    const next = await call('POST', '/verifications/claim-next')
    expect(next.mine).toBe(true)
    expect(next.id).toBe(q.items.find((r: any) => !r.claimed_by).id) // the oldest unclaimed one
    await signIn('superadmin@example.com') // someone else cannot take or decide a claimed request
    expect(await status(call('POST', `/verifications/${next.id}/claim`))).toBe(409)
    expect(await status(call('POST', `/verifications/${next.id}/decision`, { decision: 'approve' }))).toBe(409)
  }, T)

  it('verification: approve updates the member, leaves the queue, and is logged; reject needs a reason', async () => {
    await signIn('moderator@example.com')
    const before = (await call('GET', '/verifications?view=mine&page_size=100')).items[0]
    expect(before).toBeDefined() // claimed in the previous test
    expect(await status(call('POST', `/verifications/${before.id}/decision`, { decision: 'reject', reason: '' }))).toBe(422)
    const total = (await call('GET', '/verifications')).total
    await call('POST', `/verifications/${before.id}/decision`, { decision: 'approve' })
    expect((await call('GET', '/verifications')).total).toBe(total - 1)
    expect((await call('GET', `/users/${before.user.id}`)).verification).toBe('verified')
    expect((await call('GET', '/audit-logs?action=verification.approve&q=' + before.user.id)).total).toBeGreaterThanOrEqual(1)
    expect(await status(call('POST', `/verifications/${before.id}/decision`, { decision: 'approve' }))).toBe(409) // already handled
  }, T)

  it('verification: reject and re-upload change the member status, and a Tenant Moderator only sees their tenant', async () => {
    await signIn('tenant@example.com')
    const mine = await call('GET', '/verifications?page_size=100')
    expect(mine.items.length).toBeGreaterThan(0)
    expect(mine.items.every((r: any) => r.user.tenant?.id === 't1')).toBe(true)
    const [a, b] = mine.items.filter((r: any) => !r.claimed_by)
    await call('POST', `/verifications/${a.id}/claim`)
    await call('POST', `/verifications/${a.id}/decision`, { decision: 'reject', reason_code: 'Name does not match', reason: 'Name on ID differs' })
    expect((await call('GET', `/users/${a.user.id}`)).verification).toBe('rejected')
    if (b) {
      await call('POST', `/verifications/${b.id}/claim`)
      await call('POST', `/verifications/${b.id}/decision`, { decision: 'reupload', reason: 'Document is cut off' })
      expect((await call('GET', `/users/${b.user.id}`)).verification).toBe('unverified')
    }
    await signIn('superadmin@example.com')
    const other = (await call('GET', '/verifications?page_size=100')).items.find((r: any) => r.user.tenant?.id !== 't1')
    await signIn('tenant@example.com')
    expect(await status(call('GET', `/verifications/${other.id}`))).toBe(404)
  }, T)

  it('verification: releasing a claim frees it', async () => {
    await signIn('moderator@example.com')
    const n = await call('POST', '/verifications/claim-next')
    await call('POST', `/verifications/${n.id}/release`)
    const again = (await call('GET', '/verifications?page_size=100')).items.find((r: any) => r.id === n.id)
    expect(again.claimed_by).toBeNull()
  }, T)

  it('reports: nearest deadline first, with the documented time limits per category', async () => {
    await signIn('moderator@example.com')
    const q = await call('GET', '/reports?page_size=100')
    const due = q.items.map((r: any) => r.due_at)
    expect(due).toEqual([...due].sort())
    for (const r of q.items) {
      const hours = (new Date(r.due_at).getTime() - new Date(r.created_at).getTime()) / 3_600_000
      expect(hours).toBe(r.sla_hours)
      if (['Nudity', 'Impersonation', 'Morphed image'].includes(r.category)) expect(r.sla_hours).toBe(2)
      if (r.category === 'Government or court order') expect(r.sla_hours).toBe(3)
      if (r.category === 'Harassment') expect(r.sla_hours).toBe(36)
    }
  }, T)

  it('reports: only the reported message and nearby context are returned, not the whole chat', async () => {
    await signIn('moderator@example.com')
    const list = (await call('GET', '/reports?page_size=100')).items
    for (const item of list.slice(0, 6)) {
      const d = await call('GET', `/reports/${item.id}`)
      expect(d.messages.some((m: any) => m.flagged)).toBe(true)
      expect(d.messages.length).toBeLessThanOrEqual(5)
    }
  }, T)

  it('reports: a Tenant Moderator cannot open another tenant\'s report', async () => {
    await signIn('superadmin@example.com')
    const all = (await call('GET', '/reports?page_size=100')).items
    await signIn('tenant@example.com')
    const mine = (await call('GET', '/reports?page_size=100')).items
    expect(mine.length).toBeLessThan(all.length)
    const hidden = all.find((r: any) => !mine.some((m: any) => m.id === r.id))
    expect(await status(call('GET', `/reports/${hidden.id}`))).toBe(404)
  }, T)

  it('reports: reasons are required, suspension and escalation follow the role, assigned reports stay with their owner', async () => {
    await signIn('moderator@example.com')
    const open = (await call('GET', '/reports?page_size=100')).items
    const free = open.filter((r: any) => !r.assignee && r.status === 'open' && r.reported.id !== 'U-10402')
    const owned = open.find((r: any) => r.assignee && !r.mine)
    expect(await status(call('POST', `/reports/${free[0].id}/actions`, { type: 'dismiss', reason: '' }))).toBe(422)
    expect(await status(call('POST', `/reports/${free[0].id}/actions`, { type: 'suspend', days: 31, reason: 'Repeated abuse' }))).toBe(422)
    expect(await status(call('POST', `/reports/${free[0].id}/actions`, { type: 'escalate', reason: 'Needs a second opinion' }))).toBe(0)
    expect(await status(call('POST', `/reports/${owned.id}/actions`, { type: 'dismiss', reason: 'No violation found' }))).toBe(409)
    await signIn('superadmin@example.com')
    expect(await status(call('POST', `/reports/${free[0].id}/actions`, { type: 'escalate', reason: 'Nothing above me' }))).toBe(403)
    expect(await status(call('POST', `/reports/${owned.id}/actions`, { type: 'dismiss', reason: 'No violation found' }))).toBe(0) // SuperAdmin can take over
  }, T)

  it('reports: warning closes the report, reaches the user history, and cannot be repeated', async () => {
    await signIn('moderator@example.com')
    const r = (await call('GET', '/reports?view=unassigned&page_size=100')).items.find((x: any) => x.status === 'open')
    const before = (await call('GET', `/users/${r.reported.id}`)).warnings
    await call('POST', `/reports/${r.id}/actions`, { type: 'assign' })
    await call('POST', `/reports/${r.id}/actions`, { type: 'warn', reason: 'Message broke the rules' })
    const u = await call('GET', `/users/${r.reported.id}`)
    expect(u.warnings).toBe(before + 1)
    expect(u.history.some((h: any) => h.action === 'user.warn' && h.reason.includes(r.id))).toBe(true)
    expect((await call('GET', `/reports/${r.id}`)).status).toBe('resolved')
    expect(await status(call('POST', `/reports/${r.id}/actions`, { type: 'dismiss', reason: 'Second action attempt' }))).toBe(409)
  }, T)

  it('reports: the dashboard counts match the queue', async () => {
    await signIn('moderator@example.com')
    const total = (await call('GET', '/reports')).total
    const s = await call('GET', '/analytics/summary')
    expect(s.open_reports).toBe(total)
  }, T)

  it('moderation: oldest first, filter by type, and a Tenant Moderator only sees their tenant', async () => {
    await signIn('moderator@example.com')
    const all = (await call('GET', '/moderation/items?page_size=100')).items
    const times = all.map((r: any) => r.submitted_at)
    expect(times).toEqual([...times].sort())
    expect(new Set(all.map((r: any) => r.type))).toEqual(new Set(['photo', 'bio', 'fake_flag']))
    expect((await call('GET', '/moderation/items?type=bio&page_size=100')).items.every((r: any) => r.type === 'bio' && r.bio.text)).toBe(true)
    await signIn('tenant@example.com')
    const mine = (await call('GET', '/moderation/items?page_size=100')).items
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.length).toBeLessThan(all.length)
    expect(mine.every((r: any) => r.user.tenant?.id === 't1')).toBe(true)
  }, T)

  it('moderation: rejections need a reason and are one at a time; fake flags cannot be bulk approved', async () => {
    await signIn('moderator@example.com')
    const all = (await call('GET', '/moderation/items?page_size=100')).items
    const bios = all.filter((r: any) => r.type === 'bio'), flag = all.find((r: any) => r.type === 'fake_flag')
    expect(await status(call('POST', '/moderation/decisions', { ids: [bios[0].id], decision: 'reject', reason: '' }))).toBe(422)
    expect(await status(call('POST', '/moderation/decisions', { ids: [bios[0].id, bios[1].id], decision: 'reject', reason: 'Contains contact details' }))).toBe(422)
    expect(await status(call('POST', '/moderation/decisions', { ids: [], decision: 'approve' }))).toBe(422)
    const r = await call('POST', '/moderation/decisions', { ids: [bios[0].id, flag.id], decision: 'approve' })
    expect(r.results.find((x: any) => x.id === bios[0].id).ok).toBe(true)
    const f = r.results.find((x: any) => x.id === flag.id)
    expect(f.ok).toBe(false)
    expect(f.error).toMatch(/individual/)
  }, T)

  it('moderation: approving a photo updates the member and is logged; a second decision is refused', async () => {
    await signIn('moderator@example.com')
    const photo = (await call('GET', '/moderation/items?type=photo&page_size=100')).items[0]
    expect((await call('GET', `/users/${photo.user.id}`)).photos[0].moderation).toBe('pending')
    await call('POST', '/moderation/decisions', { ids: [photo.id], decision: 'approve' })
    expect((await call('GET', `/users/${photo.user.id}`)).photos[0].moderation).toBe('approved')
    expect((await call('GET', `/moderation/items?type=photo&page_size=100`)).items.some((r: any) => r.id === photo.id)).toBe(false)
    expect((await call('GET', `/users/${photo.user.id}`)).history.some((h: any) => h.action === 'moderation.approve')).toBe(true)
    expect(await status(call('POST', '/moderation/decisions', { ids: [photo.id], decision: 'approve' }))).toBe(409)
  }, T)

  it('moderation: rejecting a bio removes it, and confirming a fake profile sends the member back to verification', async () => {
    await signIn('moderator@example.com')
    const all = (await call('GET', '/moderation/items?page_size=100')).items
    const bio = all.find((r: any) => r.type === 'bio'), flag = all.find((r: any) => r.type === 'fake_flag')
    await call('POST', '/moderation/decisions', { ids: [bio.id], decision: 'reject', reason_code: 'Promotional content', reason: 'Advertises a shop' })
    expect((await call('GET', `/users/${bio.user.id}`)).bio.moderation).toBe('rejected')
    await call('POST', '/moderation/decisions', { ids: [flag.id], decision: 'reject', reason_code: 'Reused identity', reason: 'Same photos on other accounts' })
    expect((await call('GET', `/users/${flag.user.id}`)).verification).toBe('unverified')
  }, T)

  it('enforcement: active actions end soonest first with permanent bans last, and a Tenant Moderator only sees their tenant', async () => {
    await signIn('moderator@example.com')
    const all = (await call('GET', '/sanctions?page_size=100')).items
    expect(all.some((r: any) => r.type === 'suspension')).toBe(true)
    expect(all.some((r: any) => r.type === 'ban')).toBe(true)
    const ends = all.map((r: any) => r.expires_at ?? '9999-12-31')
    expect(ends).toEqual([...ends].sort())
    expect(all.at(-1).type).toBe('ban')
    await signIn('tenant@example.com')
    const mine = (await call('GET', '/sanctions?page_size=100')).items
    expect(mine.length).toBeLessThan(all.length)
    expect(mine.every((r: any) => r.user.tenant?.id === 't1')).toBe(true)
  }, T)

  it('enforcement: a new suspension appears in the list, and a ban replaces it', async () => {
    await signIn('superadmin@example.com')
    const victim = (await call('GET', '/users?status=active&page_size=100')).items.find((u: any) => !u.tenant)
    await call('POST', `/users/${victim.id}/actions`, { type: 'suspend', days: 5, reason: 'Repeated rude messages' })
    let list = (await call('GET', '/sanctions?page_size=100')).items.filter((r: any) => r.user.id === victim.id)
    expect(list).toHaveLength(1)
    expect(list[0].type).toBe('suspension')
    expect(list[0].issued_by_me).toBe(true)
    await call('POST', `/users/${victim.id}/actions`, { type: 'ban', reason: 'Escalated after review', totp: DEMO_TOTP })
    list = (await call('GET', '/sanctions?page_size=100')).items.filter((r: any) => r.user.id === victim.id)
    expect(list.map((r: any) => r.type)).toEqual(['ban'])
  }, T)

  it('enforcement: lifting needs a reason, restores the member, and only a SuperAdmin can lift a ban', async () => {
    await signIn('moderator@example.com')
    const items = (await call('GET', '/sanctions?page_size=100')).items
    const susp = items.find((r: any) => r.type === 'suspension'), ban = items.find((r: any) => r.type === 'ban')
    expect(await status(call('POST', `/sanctions/${susp.id}/lift`, { reason: '' }))).toBe(422)
    expect(await status(call('POST', `/sanctions/${ban.id}/lift`, { reason: 'Reviewed and fine' }))).toBe(403)
    await call('POST', `/sanctions/${susp.id}/lift`, { reason: 'Member apologised' })
    expect((await call('GET', `/users/${susp.user.id}`)).status).toBe('active')
    expect(await status(call('POST', `/sanctions/${susp.id}/lift`, { reason: 'Second attempt here' }))).toBe(409)
    await signIn('superadmin@example.com')
    expect(await status(call('POST', `/sanctions/${ban.id}/lift`, { reason: 'Confirmed by evidence' }))).toBe(0)
    expect((await call('GET', `/users/${ban.user.id}`)).status).toBe('active')
  }, T)

  it('enforcement: extending is capped by the role, and a permanent ban cannot be extended', async () => {
    await signIn('moderator@example.com')
    const items = (await call('GET', '/sanctions?page_size=100')).items
    const susp = items.find((r: any) => r.type === 'suspension'), ban = items.find((r: any) => r.type === 'ban')
    expect(await status(call('POST', `/sanctions/${susp.id}/extend`, { days: 30, reason: 'Still a concern' }))).toBe(422) // more than 30 days in total
    expect(await status(call('POST', `/sanctions/${susp.id}/extend`, { days: 1, reason: '' }))).toBe(422)
    await signIn('superadmin@example.com')
    expect(await status(call('POST', `/sanctions/${ban.id}/extend`, { days: 3, reason: 'Trying to extend a ban' }))).toBe(422)
    const before = (await call('GET', '/sanctions?page_size=100')).items.find((r: any) => r.id === susp.id).expires_at
    await call('POST', `/sanctions/${susp.id}/extend`, { days: 3, reason: 'More time to review' })
    const after = (await call('GET', '/sanctions?page_size=100')).items.find((r: any) => r.id === susp.id).expires_at
    expect(new Date(after).getTime() - new Date(before).getTime()).toBe(3 * 86_400_000)
  }, T)

  it('appeals: whoever issued the action cannot decide the appeal', async () => {
    await signIn('moderator@example.com')
    const pending = (await call('GET', '/appeals?status=pending&page_size=100')).items
    const own = pending.find((a: any) => a.sanction.issued_by_me)
    expect(own).toBeDefined()
    expect(own.can_decide).toBe(false)
    expect(own.blocked_reason).toMatch(/different reviewer/)
    expect(await status(call('POST', `/appeals/${own.id}/decision`, { decision: 'overturn', reason: 'I changed my mind' }))).toBe(403)
    const someoneElses = pending.find((a: any) => a.can_decide)
    expect(someoneElses).toBeDefined()
    expect(someoneElses.sanction.issued_by_me).toBe(false)
  }, T)

  it('appeals: a different reviewer can overturn or uphold, once, with a reason', async () => {
    await signIn('moderator@example.com')
    const ok = (await call('GET', '/appeals?status=pending&page_size=100')).items.filter((a: any) => a.can_decide && a.sanction.type === 'suspension')
    expect(ok.length).toBeGreaterThanOrEqual(1)
    expect(await status(call('POST', `/appeals/${ok[0].id}/decision`, { decision: 'overturn', reason: '' }))).toBe(422)
    await call('POST', `/appeals/${ok[0].id}/decision`, { decision: 'overturn', reason: 'The message was a misunderstanding' })
    expect((await call('GET', `/users/${ok[0].user.id}`)).status).toBe('active')
    expect(await status(call('POST', `/appeals/${ok[0].id}/decision`, { decision: 'uphold', reason: 'Second decision attempt' }))).toBe(409)
    expect((await call('GET', '/appeals?status=decided&page_size=100')).items.some((a: any) => a.id === ok[0].id && a.status === 'overturned')).toBe(true)
  }, T)

  it('appeals: ban appeals need a SuperAdmin, and lifting an action closes its waiting appeal', async () => {
    await signIn('moderator@example.com')
    const banAppeal = (await call('GET', '/appeals?status=pending&page_size=100')).items.find((a: any) => a.sanction.type === 'ban')
    expect(banAppeal).toBeDefined()
    expect(banAppeal.can_decide).toBe(false)
    expect(await status(call('POST', `/appeals/${banAppeal.id}/decision`, { decision: 'uphold', reason: 'Not my call to make' }))).toBe(403)
    await signIn('superadmin@example.com')
    const mineToLift = (await call('GET', '/appeals?status=pending&page_size=100')).items.find((a: any) => a.sanction.type === 'suspension')
    expect(mineToLift).toBeDefined()
    await call('POST', `/sanctions/${mineToLift.sanction.id}/lift`, { reason: 'Lifting after a review' })
    const decided = (await call('GET', '/appeals?status=decided&page_size=100')).items.find((a: any) => a.id === mineToLift.id)
    expect(decided.status).toBe('overturned')
  }, T)

  it('grievances: only SuperAdmin and Moderator, nearest legal deadline first', async () => {
    await signIn('tenant@example.com')
    expect(await status(call('GET', '/grievances'))).toBe(403)
    await signIn('moderator@example.com')
    const q = await call('GET', '/grievances?page_size=100')
    const due = q.items.map((r: any) => r.next_due_at)
    expect(due).toEqual([...due].sort())
    for (const r of q.items) {
      expect(r.ack_hours).toBe(24)
      const hours = (new Date(r.resolve_due_at).getTime() - new Date(r.received_at).getTime()) / 3_600_000
      expect(hours).toBe({ nudity_impersonation: 2, legal_order: 3, content_removal: 36, general: 168 }[r.category as string])
      if (!r.acknowledged_at && r.category === 'general') expect(r.next_due_kind).toBe('acknowledge') // the 24 hour clock comes first
      if (r.acknowledged_at) expect(r.next_due_kind).toBe('resolve')
    }
  }, T)

  it('grievances: anyone can acknowledge, once; assigned tickets stay with their owner for others', async () => {
    await signIn('moderator@example.com')
    const open = (await call('GET', '/grievances?page_size=100')).items
    const unacked = open.find((r: any) => !r.acknowledged_at && !r.assignee)
    await call('PATCH', `/grievances/${unacked.id}`, { action: 'acknowledge' })
    expect(await status(call('PATCH', `/grievances/${unacked.id}`, { action: 'acknowledge' }))).toBe(409)
    expect((await call('GET', `/grievances/${unacked.id}`)).timeline.some((e: any) => /Acknowledged/.test(e.text))).toBe(true)
    const owned = open.find((r: any) => r.assignee && !r.mine && r.category === 'general')
    expect(await status(call('PATCH', `/grievances/${owned.id}`, { action: 'resolve', outcome: 'information_provided', reason: 'We have replied.' }))).toBe(409)
    expect(await status(call('PATCH', `/grievances/${owned.id}`, { action: 'acknowledge' }))).toBe(owned.acknowledged_at ? 409 : 0)
    await signIn('superadmin@example.com') // SuperAdmin can take over
    expect(await status(call('PATCH', `/grievances/${owned.id}`, { action: 'assign', assignee_id: 'u1' }))).toBe(0)
    expect((await call('GET', `/grievances/${owned.id}`)).assignee.id).toBe('u1')
  }, T)

  it('grievances: a court or government order must be recorded before the ticket can be resolved', async () => {
    await signIn('moderator@example.com')
    const legalList = (await call('GET', '/grievances?category=legal_order&page_size=100')).items.filter((r: any) => !r.assignee && !r.mine)
    let legal = legalList[0]
    for (const cand of legalList) if (!(await call('GET', `/grievances/${cand.id}`)).order) { legal = cand; break } // prefer one with no order on record yet
    const general = (await call('GET', '/grievances?category=general&page_size=100')).items.find((r: any) => !r.assignee)
    expect(await status(call('PATCH', `/grievances/${general.id}`, { action: 'record_order', authority: 'Court', reference: 'X/1', order_date: '2026-12-01', reason: 'Not an order' }))).toBe(422)
    expect(await status(call('PATCH', `/grievances/${legal.id}`, { action: 'record_order', authority: '', reference: '', order_date: '', reason: 'Order to remove a profile' }))).toBe(422)
    expect(await status(call('PATCH', `/grievances/${legal.id}`, { action: 'record_order', authority: 'District court', reference: 'ORD/2026/900', order_date: '2999-01-01', reason: 'Order to remove a profile' }))).toBe(422) // not in the future
    if (!(await call('GET', `/grievances/${legal.id}`)).order) {
      expect(await status(call('PATCH', `/grievances/${legal.id}`, { action: 'resolve', outcome: 'content_removed', reason: 'The profile was removed.' }))).toBe(422)
      await call('PATCH', `/grievances/${legal.id}`, { action: 'record_order', authority: 'District court', reference: 'ORD/2026/900', order_date: '2026-12-01', reason: 'Order to remove a profile' })
    }
    const d = await call('GET', `/grievances/${legal.id}`)
    expect(d.order.reference).toBeTruthy()
    expect(await status(call('PATCH', `/grievances/${legal.id}`, { action: 'resolve', outcome: 'content_removed', reason: 'The profile was removed.' }))).toBe(0)
  }, T)

  it('grievances: resolving needs an outcome and a message, counts as the acknowledgement, and leaves the open list', async () => {
    await signIn('moderator@example.com')
    const t = (await call('GET', '/grievances?category=content_removal&page_size=100')).items.find((r: any) => !r.acknowledged_at && !r.assignee) ?? (await call('GET', '/grievances?category=general&page_size=100')).items.find((r: any) => !r.acknowledged_at && !r.assignee)
    expect(t).toBeDefined()
    expect(await status(call('PATCH', `/grievances/${t.id}`, { action: 'resolve', outcome: 'nonsense', reason: 'We have replied.' }))).toBe(422)
    expect(await status(call('PATCH', `/grievances/${t.id}`, { action: 'resolve', outcome: 'information_provided', reason: '' }))).toBe(422)
    const total = (await call('GET', '/grievances')).total
    await call('PATCH', `/grievances/${t.id}`, { action: 'resolve', outcome: 'information_provided', reason: 'We have replied to you by email.' })
    const done = await call('GET', `/grievances/${t.id}`)
    expect(done.status).toBe('resolved')
    expect(done.acknowledged_at).toBeTruthy()
    expect((await call('GET', '/grievances')).total).toBe(total - 1)
    expect((await call('GET', '/grievances?view=resolved&page_size=100')).items.some((r: any) => r.id === t.id)).toBe(true)
    expect(await status(call('PATCH', `/grievances/${t.id}`, { action: 'assign' }))).toBe(409)
  }, T)

  it('grievances: overdue view only lists past-deadline tickets, every action is audit logged, contact stays masked', async () => {
    await signIn('moderator@example.com')
    const overdue = (await call('GET', '/grievances?view=overdue&page_size=100')).items
    expect(overdue.length).toBeGreaterThan(0)
    expect(overdue.every((r: any) => new Date(r.next_due_at).getTime() < Date.now())).toBe(true)
    expect(overdue[0].complainant.contact_masked).toMatch(/^.•••@/)
    expect((await call('GET', '/audit-logs?action=grievance.resolve&page_size=100')).total).toBeGreaterThan(0)
  }, T)

  it('privacy: SuperAdmin only; deletions carry a 30 day clock and come first', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('GET', '/privacyrequests'))).toBe(403)
    await signIn('superadmin@example.com')
    const q = (await call('GET', '/privacyrequests?page_size=100')).items
    for (const r of q) {
      if (r.type === 'deletion') expect((new Date(r.due_at).getTime() - new Date(r.received_at).getTime()) / 86_400_000).toBe(30)
      else expect(r.due_at).toBeNull()
    }
    const kinds = q.map((r: any) => (r.due_at ? 'D' : 'o')).join('')
    expect(kinds).toMatch(/^D+o+$/) // every deadline-bound request is before the rest
    const dues = q.filter((r: any) => r.due_at).map((r: any) => r.due_at)
    expect(dues).toEqual([...dues].sort())
    const overdue = (await call('GET', '/privacyrequests?view=overdue&page_size=100')).items
    expect(overdue.length).toBeGreaterThan(0)
    expect(overdue.every((r: any) => r.type === 'deletion' && new Date(r.due_at).getTime() < Date.now())).toBe(true)
  }, T)

  it('privacy: identity must be verified before anything is fulfilled, and only once', async () => {
    await signIn('superadmin@example.com')
    const r = (await call('GET', '/privacyrequests?view=needs_identity&type=consent_withdrawal&page_size=100')).items[0]
    expect(await status(call('PATCH', `/privacyrequests/${r.id}`, { action: 'fulfil', reason: 'Stopped sending marketing' }))).toBe(422)
    expect(await status(call('PATCH', `/privacyrequests/${r.id}`, { action: 'verify_identity', method: '' }))).toBe(422)
    await call('PATCH', `/privacyrequests/${r.id}`, { action: 'verify_identity', method: 'registered_phone' })
    expect(await status(call('PATCH', `/privacyrequests/${r.id}`, { action: 'verify_identity', method: 'registered_phone' }))).toBe(409)
    expect(await status(call('PATCH', `/privacyrequests/${r.id}`, { action: 'fulfil', reason: '' }))).toBe(422)
    await call('PATCH', `/privacyrequests/${r.id}`, { action: 'fulfil', reason: 'Marketing messages switched off' }) // no code needed for this type
    expect((await call('GET', `/privacyrequests/${r.id}`)).status).toBe('fulfilled')
    expect(await status(call('PATCH', `/privacyrequests/${r.id}`, { action: 'reject', reason: 'Too late to reject' }))).toBe(409)
  }, T)

  it('privacy: deletion needs a fresh code, removes the member, and keeps payment records', async () => {
    await signIn('superadmin@example.com')
    const ready = (await call('GET', '/privacyrequests?type=deletion&page_size=100')).items
    const target = ready.find((r: any) => r.status === 'identity_verified') ?? ready[0]
    if (target.status === 'received') await call('PATCH', `/privacyrequests/${target.id}`, { action: 'verify_identity', method: 'registered_email' })
    const d = await call('GET', `/privacyrequests/${target.id}`)
    expect(d.retention.keep_years).toBe(7)
    expect(await status(call('PATCH', `/privacyrequests/${target.id}`, { action: 'fulfil', reason: 'Member asked for deletion', totp: '000000' }))).toBe(422)
    expect(await status(call('PATCH', `/privacyrequests/${target.id}`, { action: 'fulfil', reason: 'Member asked for deletion' }))).toBe(422)
    await call('PATCH', `/privacyrequests/${target.id}`, { action: 'fulfil', reason: 'Member asked for deletion', totp: DEMO_TOTP })
    expect(await status(call('GET', `/users/${target.member.id}`))).toBe(404)
    expect((await call('GET', `/privacyrequests/${target.id}`)).member.status).toBe('deleted')
  }, T)

  it('privacy: access and export give an expiring file, correction changes the data, reject needs a reason', async () => {
    await signIn('superadmin@example.com')
    const list = (await call('GET', '/privacyrequests?page_size=100')).items
    const exp = list.find((r: any) => r.type === 'export' || r.type === 'access')
    if (exp.status === 'received') await call('PATCH', `/privacyrequests/${exp.id}`, { action: 'verify_identity', method: 'id_document' })
    expect(await status(call('PATCH', `/privacyrequests/${exp.id}`, { action: 'fulfil', reason: 'Prepared the data' }))).toBe(422) // needs a code
    const out = await call('PATCH', `/privacyrequests/${exp.id}`, { action: 'fulfil', reason: 'Prepared the data', totp: DEMO_TOTP })
    expect(out.download_url).toContain('data:text/csv')
    expect(new Date(out.expires_at).getTime()).toBeGreaterThan(Date.now())
    expect(decodeURIComponent(out.download_url)).toContain('Field,Value')
    const cor = list.find((r: any) => r.type === 'correction' && r.status !== 'fulfilled' && r.status !== 'rejected')
    const detail = await call('GET', `/privacyrequests/${cor.id}`)
    if (cor.status === 'received') await call('PATCH', `/privacyrequests/${cor.id}`, { action: 'verify_identity', method: 'registered_email' })
    await call('PATCH', `/privacyrequests/${cor.id}`, { action: 'fulfil', reason: 'Updated as asked' })
    const u = await call('GET', `/users/${cor.member.id}`)
    expect(detail.details.field === 'City' ? u.city : u.name).toBe(detail.details.requested)
    const rej = (await call('GET', '/privacyrequests?page_size=100')).items[0]
    expect(await status(call('PATCH', `/privacyrequests/${rej.id}`, { action: 'reject', reason: '' }))).toBe(422)
    await call('PATCH', `/privacyrequests/${rej.id}`, { action: 'reject', reason: 'We could not confirm who you are.' })
    expect((await call('GET', `/privacyrequests/${rej.id}`)).status).toBe('rejected')
    expect((await call('GET', '/audit-logs?action=privacy.fulfil&page_size=100')).total).toBeGreaterThan(0)
  }, T)

  it('plans: SuperAdmin only, with active member counts that match the subscribers list', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('GET', '/plans'))).toBe(403)
    expect(await status(call('GET', '/subscriptions'))).toBe(403)
    await signIn('superadmin@example.com')
    const plans = (await call('GET', '/plans?page_size=100')).items
    expect(plans.some((p: any) => p.status === 'retired')).toBe(true)
    const subs = (await call('GET', '/subscriptions?page_size=100')).items
    for (const p of plans) expect(subs.filter((s: any) => s.plan.id === p.id).length).toBe(p.active_subscribers)
    const prices = plans.map((p: any) => p.price_inr)
    expect(prices).toEqual([...prices].sort((a: number, b: number) => a - b))
  }, T)

  it('plans: creating checks every field, and names must be unique', async () => {
    await signIn('superadmin@example.com')
    const ok = { name: 'Diwali Special', description: 'Seasonal plan', price_inr: 2499, duration_months: 3, limits: { interests_per_day: 60, contact_views_per_month: 50, boosts_per_month: 2 } }
    expect(await status(call('POST', '/plans', { ...ok, name: 'A' }))).toBe(422)
    expect(await status(call('POST', '/plans', { ...ok, name: 'gold' }))).toBe(422) // already exists, in any case
    expect(await status(call('POST', '/plans', { ...ok, price_inr: 0 }))).toBe(422)
    expect(await status(call('POST', '/plans', { ...ok, duration_months: 2 }))).toBe(422)
    expect(await status(call('POST', '/plans', { ...ok, limits: { ...ok.limits, interests_per_day: 500 } }))).toBe(422)
    const created = await call('POST', '/plans', ok)
    expect(created.status).toBe('active')
    expect(created.active_subscribers).toBe(0)
    expect((await call('GET', '/plans?page_size=100')).items.some((p: any) => p.id === created.id)).toBe(true)
  }, T)

  it('plans: a price change leaves running subscriptions alone, and stale edits are refused', async () => {
    await signIn('superadmin@example.com')
    const gold = (await call('GET', '/plans?page_size=100')).items.find((p: any) => p.name === 'Gold')
    const before = (await call('GET', '/subscriptions?plan=plan_gold&page_size=100')).items
    const edit = { name: 'Gold', description: gold.description, price_inr: 2299, duration_months: 3, limits: gold.limits }
    expect(await status(call('PATCH', `/plans/${gold.id}`, { ...edit, reason: 'Festival season price rise' }, { ifMatch: String(gold.version + 7) }))).toBe(409) // someone else changed it
    expect(await status(call('PATCH', `/plans/${gold.id}`, { ...edit, reason: '' }, { ifMatch: String(gold.version) }))).toBe(422) // a price change needs a reason
    const saved = await call('PATCH', `/plans/${gold.id}`, { ...edit, reason: 'Festival season price rise' }, { ifMatch: String(gold.version) })
    expect(saved.price_inr).toBe(2299)
    expect(saved.version).toBe(gold.version + 1)
    const after = (await call('GET', '/subscriptions?plan=plan_gold&page_size=100')).items
    expect(after.map((s: any) => s.price_paid_inr)).toEqual(before.map((s: any) => s.price_paid_inr)) // what members paid is unchanged
    expect(saved.active_subscribers).toBe(gold.active_subscribers)
    expect(await status(call('PATCH', `/plans/${gold.id}`, { ...edit, reason: 'Using the old version' }, { ifMatch: String(gold.version) }))).toBe(409)
  }, T)

  it('plans: retiring needs a reason, keeps current members, blocks edits and grants, and can be undone', async () => {
    await signIn('superadmin@example.com')
    const p = (await call('GET', '/plans?page_size=100')).items.find((x: any) => x.name === 'Silver')
    expect(await status(call('PATCH', `/plans/${p.id}`, { action: 'retire', reason: '' }))).toBe(422)
    const r = await call('PATCH', `/plans/${p.id}`, { action: 'retire', reason: 'Replaced by a new plan' }, { ifMatch: String(p.version) })
    expect(r.status).toBe('retired')
    expect(r.active_subscribers).toBe(p.active_subscribers)
    expect(await status(call('PATCH', `/plans/${p.id}`, { action: 'retire', reason: 'Second attempt here' }))).toBe(409)
    expect(await status(call('PATCH', `/plans/${p.id}`, { name: 'Silver', price_inr: 999, duration_months: 1, limits: p.limits }))).toBe(409)
    const free = (await call('GET', '/users?plan=free&status=active&page_size=100')).items[0]
    expect(await status(call('POST', '/subscriptions', { user_id: free.id, plan_id: p.id, reason: 'Goodwill after a problem' }))).toBe(422)
    expect((await call('PATCH', `/plans/${p.id}`, { action: 'reactivate' })).status).toBe('active')
  }, T)

  it('plans: granting finds a real member, needs a reason, makes them premium, and refuses double grants', async () => {
    await signIn('superadmin@example.com')
    const free = (await call('GET', '/users?plan=free&status=active&page_size=100')).items.filter((u: any) => !/^$/.test(u.id))
    const target = (await Promise.all(free.slice(0, 20).map(async (u: any) => ({ u, subs: (await call('GET', '/subscriptions?page_size=100')).items.some((s: any) => s.user.id === u.id) })))).find((x) => !x.subs)!.u
    expect(await status(call('POST', '/subscriptions', { user_id: 'U-00000', plan_id: 'plan_gold', reason: 'Goodwill after a problem' }))).toBe(422)
    expect(await status(call('POST', '/subscriptions', { user_id: target.id, plan_id: 'plan_gold', reason: '' }))).toBe(422)
    await call('POST', '/subscriptions', { user_id: target.id, plan_id: 'plan_gold', reason: 'Goodwill after a problem' })
    expect((await call('GET', `/users/${target.id}`)).plan).toBe('premium')
    const row = (await call('GET', '/subscriptions?source=grant&page_size=100')).items.find((s: any) => s.user.id === target.id)
    expect(row.price_paid_inr).toBe(0)
    expect(row.granted_by).toBe('Asha Rao')
    expect(await status(call('POST', '/subscriptions', { user_id: target.id, plan_id: 'plan_gold_plus', reason: 'Trying to grant twice' }))).toBe(409)
    expect((await call('GET', '/audit-logs?action=plan.grant&page_size=100')).total).toBeGreaterThan(0)
  }, T)

  afterEach(() => { vi.useRealTimers() })

  it('payments: SuperAdmin only, newest first, with a summary that adds up', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('GET', '/payments'))).toBe(403)
    expect(await status(call('POST', '/payments/pay_x/refund', { reason: 'Not allowed', totp: DEMO_TOTP }))).toBe(403)
    await signIn('superadmin@example.com')
    const out = await call('GET', '/payments?page_size=100')
    const times = out.items.map((r: any) => r.created_at)
    expect(times).toEqual([...times].sort().reverse())
    expect(new Set(out.items.map((r: any) => r.status))).toEqual(new Set(['paid', 'failed', 'pending', 'refunded', 'partially_refunded']))
    const collected = out.items.filter((r: any) => ['paid', 'refunded', 'partially_refunded'].includes(r.status)).reduce((n: number, r: any) => n + r.amount_inr, 0)
    expect(out.summary.collected_inr).toBe(collected)
    expect(out.summary.waiting).toBe(out.items.filter((r: any) => r.waiting_too_long).length)
    expect(out.items.filter((r: any) => r.status === 'paid').every((r: any) => r.invoice_no && r.webhook_verified_at)).toBe(true)
  }, T)

  it('payments: a refund needs a reason and a fresh code, stays pending until the webhook, and never goes through twice', async () => {
    await signIn('superadmin@example.com')
    const pay = (await call('GET', '/payments?status=paid&page_size=100')).items.find((r: any) => r.amount_inr >= 1000 && !r.refund_pending)
    const opts = { idempotencyKey: 'key-refund-1' }
    expect(await status(call('POST', `/payments/${pay.id}/refund`, { amount: 500, reason: '', totp: DEMO_TOTP }, opts))).toBe(422)
    expect(await status(call('POST', `/payments/${pay.id}/refund`, { amount: 500, reason: 'Member was charged twice', totp: '000000' }, opts))).toBe(422)
    expect(await status(call('POST', `/payments/${pay.id}/refund`, { amount: pay.amount_inr + 1, reason: 'Member was charged twice', totp: DEMO_TOTP }, opts))).toBe(422)
    expect(await status(call('POST', `/payments/${pay.id}/refund`, { amount: 0, reason: 'Member was charged twice', totp: DEMO_TOTP }, opts))).toBe(422)
    const first = await call('POST', `/payments/${pay.id}/refund`, { amount: 500, reason: 'Member was charged twice', totp: DEMO_TOTP }, opts)
    expect(first.status).toBe('pending')
    const again = await call('POST', `/payments/${pay.id}/refund`, { amount: 500, reason: 'Member was charged twice', totp: DEMO_TOTP }, opts) // a retry with the same key
    expect(again.refund_id).toBe(first.refund_id)
    const d = await call('GET', `/payments/${pay.id}`)
    expect(d.refunds).toHaveLength(1)
    expect(d.status).toBe('paid') // not changed by the click: only the webhook changes it
    expect(d.refund_pending).toBe(true)
    expect(d.refundable_inr).toBe(pay.amount_inr - 500)
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() + 20_000) // the refund webhook arrives
    const after = await call('GET', `/payments/${pay.id}`)
    expect(after.refund_pending).toBe(false)
    expect(after.status).toBe('partially_refunded')
    expect(after.refunds[0].status).toBe('processed')
    expect(after.refunded_inr).toBe(500)
    const rest = await call('POST', `/payments/${pay.id}/refund`, { reason: 'Refunding the rest too', totp: DEMO_TOTP }, { idempotencyKey: 'key-refund-2' }) // no amount means everything left
    expect(rest.amount_inr).toBe(pay.amount_inr - 500)
    expect(await status(call('POST', `/payments/${pay.id}/refund`, { amount: 1, reason: 'Nothing is left to give', totp: DEMO_TOTP }, { idempotencyKey: 'key-refund-3' }))).toBe(422)
    vi.setSystemTime(Date.now() + 20_000)
    expect((await call('GET', `/payments/${pay.id}`)).status).toBe('refunded')
    expect((await call('GET', '/audit-logs?action=payment.refund&page_size=100')).total).toBeGreaterThanOrEqual(2)
  }, T)

  it('payments: failed and waiting payments cannot be refunded', async () => {
    await signIn('superadmin@example.com')
    const failed = (await call('GET', '/payments?status=failed&page_size=100')).items[0]
    const waiting = (await call('GET', '/payments?status=pending&page_size=100')).items[0]
    for (const p of [failed, waiting]) expect(await status(call('POST', `/payments/${p.id}/refund`, { reason: 'This should not work', totp: DEMO_TOTP }, { idempotencyKey: `k-${p.id}` }))).toBe(409)
  }, T)

  it('payments: reconcile fixes payments whose webhook never arrived, creates the plan for paid ones, and is safe to repeat', async () => {
    await signIn('superadmin@example.com')
    const stuck = (await call('GET', '/payments?view=waiting&page_size=100')).items
    expect(stuck.length).toBeGreaterThan(0)
    const subsBefore = (await call('GET', '/subscriptions?page_size=100')).total
    const r = await call('POST', '/payments/reconcile', {})
    expect(r.fixed.length).toBe(stuck.length)
    expect(r.fixed.every((f: any) => ['paid', 'failed'].includes(f.to))).toBe(true)
    expect((await call('GET', '/payments?view=waiting&page_size=100')).total).toBe(0)
    const paidNow = r.fixed.filter((f: any) => f.to === 'paid').length
    expect((await call('GET', '/subscriptions?page_size=100')).total).toBe(subsBefore + paidNow)
    for (const f of r.fixed) { const d = await call('GET', `/payments/${f.id}`); expect(d.status).toBe(f.to); expect(d.webhook_verified_at).toBeTruthy(); expect(!!d.invoice_no).toBe(f.to === 'paid') }
    expect((await call('POST', '/payments/reconcile', {})).fixed).toHaveLength(0)
  }, T)

  it('payments: export needs a code, leaves out contact details, and the user page shows the same payments', async () => {
    await signIn('superadmin@example.com')
    expect(await status(call('POST', '/exports', { kind: 'payments', reason: 'Monthly accounts check', totp: '000000', filters: {} }))).toBe(422)
    const x = await call('POST', '/exports', { kind: 'payments', reason: 'Monthly accounts check', totp: DEMO_TOTP, filters: { status: 'paid' } })
    const csv = decodeURIComponent(x.download_url)
    expect(csv).toContain('Razorpay payment ID')
    expect(csv).not.toMatch(/@example\.com|900\d{6}/)
    const some = (await call('GET', '/payments?status=refunded&page_size=1')).items[0]
    const u = await call('GET', `/users/${some.user.id}`)
    expect(u.payments.some((p: any) => p.id === some.id && ['refunded', 'partially_refunded'].includes(p.status))).toBe(true)
  }, T)

  it('parent links: SuperAdmin and Moderator only, oldest first, contact masked', async () => {
    await signIn('tenant@example.com')
    expect(await status(call('GET', '/guardian-links'))).toBe(403)
    await signIn('moderator@example.com')
    const all = (await call('GET', '/guardian-links?page_size=100')).items
    const times = all.map((r: any) => r.requested_at)
    expect(times).toEqual([...times].sort())
    expect(all[0].parent.phone_masked).toMatch(/^•+\d{4}$/)
    expect(all[0].parent.email_masked).toMatch(/^.•••@/)
    expect(new Set(all.map((r: any) => r.consent.status))).toEqual(new Set(['given', 'pending', 'declined', 'withdrawn']))
  }, T)

  it('parent links: a parent cannot be approved without the adult member\'s consent, or before the parent is verified', async () => {
    await signIn('moderator@example.com')
    const waiting = (await call('GET', '/guardian-links?view=waiting&page_size=100')).items
    const noAnswer = waiting.find((r: any) => r.consent.status === 'pending')
    const unverified = waiting.find((r: any) => r.consent.status === 'given' && r.parent.verification !== 'verified')
    expect(await status(call('PATCH', `/guardian-links/${noAnswer.id}`, { action: 'approve' }))).toBe(422)
    expect(await status(call('PATCH', `/guardian-links/${unverified.id}`, { action: 'approve' }))).toBe(422)
    expect((await call('GET', `/guardian-links/${noAnswer.id}`)).status).toBe('requested')
  }, T)

  it('parent links: approving can only narrow what the member agreed to share, and the change is logged', async () => {
    await signIn('moderator@example.com')
    const ok = (await call('GET', '/guardian-links?view=waiting&consent=given&page_size=100')).items.find((r: any) => r.parent.verification === 'verified')
    const d = await call('GET', `/guardian-links/${ok.id}`)
    expect(await status(call('PATCH', `/guardian-links/${ok.id}`, { action: 'approve', fields: [] }))).toBe(422)
    const notAgreed = d.available_fields.find((f: string) => !d.consent.fields.includes(f))
    expect(await status(call('PATCH', `/guardian-links/${ok.id}`, { action: 'approve', fields: [d.consent.fields[0], notAgreed] }))).toBe(422) // cannot widen access
    const approved = await call('PATCH', `/guardian-links/${ok.id}`, { action: 'approve', fields: [d.consent.fields[0]], reason: 'Checked the documents' })
    expect(approved.status).toBe('approved')
    expect(approved.shared_fields).toEqual([d.consent.fields[0]])
    expect(await status(call('PATCH', `/guardian-links/${ok.id}`, { action: 'approve' }))).toBe(409)
    expect((await call('GET', `/users/${ok.child.id}`)).history.some((h: any) => h.action === 'guardian.approve')).toBe(true)
  }, T)

  it('parent links: rejecting and revoking need a reason, and revoking removes the parent\'s access at once', async () => {
    await signIn('superadmin@example.com')
    const waiting = (await call('GET', '/guardian-links?view=waiting&page_size=100')).items
    const target = waiting.find((r: any) => r.consent.status === 'pending')
    expect(await status(call('PATCH', `/guardian-links/${target.id}`, { action: 'reject', reason: '' }))).toBe(422)
    await call('PATCH', `/guardian-links/${target.id}`, { action: 'reject', reason: 'The member has not agreed to this link' })
    expect((await call('GET', `/guardian-links/${target.id}`)).status).toBe('rejected')
    const live = (await call('GET', '/guardian-links?status=approved&page_size=100')).items[0]
    expect(live.shared_fields.length).toBeGreaterThan(0)
    expect(await status(call('PATCH', `/guardian-links/${live.id}`, { action: 'revoke', reason: '' }))).toBe(422)
    const revoked = await call('PATCH', `/guardian-links/${live.id}`, { action: 'revoke', reason: 'Requested by the member' })
    expect(revoked.status).toBe('revoked')
    expect(revoked.shared_fields).toEqual([]) // sees nothing any more
    expect(await status(call('PATCH', `/guardian-links/${live.id}`, { action: 'revoke', reason: 'Second attempt here' }))).toBe(409)
  }, T)

  it('parent links: a withdrawn consent with access still on is flagged until it is revoked', async () => {
    await signIn('moderator@example.com')
    const flagged = (await call('GET', '/guardian-links?view=attention&page_size=100')).items
    expect(flagged.length).toBeGreaterThan(0)
    expect(flagged.every((r: any) => r.status === 'approved' && r.consent.status === 'withdrawn' && r.needs_attention)).toBe(true)
    await call('PATCH', `/guardian-links/${flagged[0].id}`, { action: 'revoke', reason: 'The member withdrew consent' })
    expect((await call('GET', '/guardian-links?view=attention&page_size=100')).items.some((r: any) => r.id === flagged[0].id)).toBe(false)
  }, T)

  const ann = { title: 'New plans are here', body: 'Take a look at the new plans and pick the one that suits you best.', channels: ['push', 'email'], audience: { plan: 'free', verification: 'any', city: '' } }
  const inTwoDays = () => new Date(Date.now() + 2 * 86_400_000).toISOString()

  it('announcements: SuperAdmin only, and the preview counts active members after their notification settings', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('GET', '/announcements'))).toBe(403)
    expect(await status(call('POST', '/announcements/preview', { audience: {}, channels: ['push'] }))).toBe(403)
    await signIn('superadmin@example.com')
    const users = [...(await call('GET', '/users?page_size=100&page=1')).items, ...(await call('GET', '/users?page_size=100&page=2')).items] // every member, across both pages
    const active = users.filter((u: any) => u.status === 'active')
    const all = await call('POST', '/announcements/preview', { audience: { plan: 'all', verification: 'any', city: '' }, channels: ['push', 'email'] })
    expect(all.audience_total).toBe(active.length) // banned, suspended and deleted members never receive it
    expect(all.push.recipients + all.push.skipped).toBe(all.audience_total)
    expect(all.email.recipients + all.email.skipped).toBe(all.audience_total)
    expect(all.push.skipped).toBeGreaterThan(0) // some members turned push off
    const free = await call('POST', '/announcements/preview', { audience: { plan: 'free', verification: 'any', city: '' }, channels: ['email'] })
    expect(free.audience_total).toBe(active.filter((u: any) => u.plan === 'free').length)
    expect(free.push).toEqual({ recipients: 0, skipped: 0 }) // push not chosen
  }, T)

  it('announcements: drafts are checked field by field, including the push length limit', async () => {
    await signIn('superadmin@example.com')
    expect(await status(call('POST', '/announcements', { ...ann, title: 'Hi' }))).toBe(422)
    expect(await status(call('POST', '/announcements', { ...ann, body: 'Too short' }))).toBe(422)
    expect(await status(call('POST', '/announcements', { ...ann, channels: [] }))).toBe(422)
    expect(await status(call('POST', '/announcements', { ...ann, body: 'x'.repeat(179) }))).toBe(422) // too long for push
    expect(await status(call('POST', '/announcements', { ...ann, channels: ['email'], body: 'x'.repeat(179) }))).toBe(0) // fine for email
    expect(await status(call('POST', '/announcements', { ...ann, audience: { plan: 'gold', verification: 'any', city: '' } }))).toBe(422)
    expect(await status(call('POST', '/announcements', { ...ann, audience: { plan: 'all', verification: 'any', city: 'Atlantis' } }))).toBe(422)
  }, T)

  it('announcements: scheduling needs 10 minutes of notice, a real audience, and works once per request', async () => {
    await signIn('superadmin@example.com')
    const draft = await call('POST', '/announcements', ann, { idempotencyKey: 'create-1' })
    expect((await call('POST', '/announcements', ann, { idempotencyKey: 'create-1' })).id).toBe(draft.id) // a retry makes no second draft
    expect(draft.status).toBe('draft')
    expect(await status(call('POST', `/announcements/${draft.id}/schedule`, { send_at: new Date(Date.now() + 5 * 60_000).toISOString() }))).toBe(422) // too soon to cancel
    expect(await status(call('POST', `/announcements/${draft.id}/schedule`, { send_at: new Date(Date.now() + 120 * 86_400_000).toISOString() }))).toBe(422)
    expect(await status(call('POST', `/announcements/${draft.id}/schedule`, { send_at: 'soon' }))).toBe(422)
    const empty = await call('POST', '/announcements', { ...ann, audience: { plan: 'premium', verification: 'unverified', city: 'Kadapa' } })
    const none = (await call('POST', '/announcements/preview', { audience: empty.audience, channels: ['push', 'email'] })).audience_total
    if (none === 0) expect(await status(call('POST', `/announcements/${empty.id}/schedule`, { send_at: inTwoDays() }))).toBe(422)
    const s = await call('POST', `/announcements/${draft.id}/schedule`, { send_at: inTwoDays() }, { idempotencyKey: 'sched-1' })
    expect(s.status).toBe('scheduled')
    expect((await call('POST', `/announcements/${draft.id}/schedule`, { send_at: inTwoDays() }, { idempotencyKey: 'sched-1' })).version).toBe(s.version)
    expect(await status(call('POST', `/announcements/${draft.id}/schedule`, { send_at: inTwoDays() }, { idempotencyKey: 'sched-2' }))).toBe(409) // already scheduled
    expect(await status(call('PATCH', `/announcements/${draft.id}`, ann))).toBe(409) // only drafts can be edited
  }, T)

  it('announcements: editing a draft refuses stale versions, and cancelling needs a reason and only works before sending', async () => {
    await signIn('superadmin@example.com')
    const d = await call('POST', '/announcements', ann)
    expect(await status(call('PATCH', `/announcements/${d.id}`, { ...ann, title: 'Updated title' }, { ifMatch: String(d.version + 3) }))).toBe(409)
    const e = await call('PATCH', `/announcements/${d.id}`, { ...ann, title: 'Updated title' }, { ifMatch: String(d.version) })
    expect(e.title).toBe('Updated title')
    expect(e.version).toBe(d.version + 1)
    expect(await status(call('POST', `/announcements/${d.id}/cancel`, { reason: 'Not scheduled yet' }))).toBe(409)
    await call('POST', `/announcements/${d.id}/schedule`, { send_at: inTwoDays() })
    expect(await status(call('POST', `/announcements/${d.id}/cancel`, { reason: '' }))).toBe(422)
    await call('POST', `/announcements/${d.id}/cancel`, { reason: 'The price was wrong' })
    expect((await call('GET', `/announcements/${d.id}`)).status).toBe('cancelled')
    expect(await status(call('POST', `/announcements/${d.id}/schedule`, { send_at: inTwoDays() }))).toBe(409)
    const copy = await call('POST', `/announcements/${d.id}/duplicate`, {})
    expect(copy.status).toBe('draft')
    expect(copy.title).toMatch(/\(copy\)$/)
    expect((await call('GET', '/audit-logs?action=announcement.cancel&page_size=100')).total).toBeGreaterThan(0)
  }, T)

  it('announcements: a scheduled one is sent on time with delivery numbers that respect preferences, and cannot be cancelled after', async () => {
    await signIn('superadmin@example.com')
    const d = await call('POST', '/announcements', ann)
    await call('POST', `/announcements/${d.id}/schedule`, { send_at: new Date(Date.now() + 60 * 60_000).toISOString() })
    const before = await call('GET', `/announcements/${d.id}`)
    expect(before.stats).toBeNull()
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() + 2 * 3_600_000)
    const after = await call('GET', `/announcements/${d.id}`)
    expect(after.status).toBe('sent')
    for (const ch of ['push', 'email'] as const) {
      expect(after.stats[ch].delivered + after.stats[ch].failed).toBe(after.stats[ch].recipients)
      expect(after.stats[ch].skipped).toBeGreaterThan(0)
    }
    expect(await status(call('POST', `/announcements/${d.id}/cancel`, { reason: 'Too late to cancel' }))).toBe(409)
  }, T)

  const md = async (type: string, extra = '') => (await call('GET', `/master-data?type=${type}&page_size=100${extra}`)).items
  const byName = async (type: string, name: string) => (await md(type)).find((x: any) => x.name === name)

  it('master data: SuperAdmin only, five lists sorted by name, with counts that match', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('GET', '/master-data'))).toBe(403)
    await signIn('superadmin@example.com')
    const sum = await call('GET', '/master-data/summary')
    expect(Object.keys(sum).sort()).toEqual(['caste', 'education', 'location', 'occupation', 'religion'])
    for (const t of Object.keys(sum)) {
      const rows = await md(t)
      expect(rows.length).toBe(sum[t].values)
      const names = rows.map((r: any) => r.name.toLowerCase())
      expect(names).toEqual([...names].sort())
    }
    expect((await md('caste')).every((c: any) => c.parent)).toBe(true) // every caste sits under a religion
    expect((await md('location', '&parent=none')).every((c: any) => !c.parent)).toBe(true) // states only
  }, T)

  it('master data: adding checks the name, the parent and duplicates', async () => {
    await signIn('superadmin@example.com')
    const hindu = await byName('religion', 'Hindu'), parsi = await byName('religion', 'Parsi'), telangana = await byName('location', 'Telangana'), hyd = await byName('location', 'Hyderabad')
    expect(await status(call('POST', '/master-data', { type: 'religion', name: 'A' }))).toBe(422)
    expect(await status(call('POST', '/master-data', { type: 'religion', name: '<script>alert(1)</script>' }))).toBe(422)
    expect(await status(call('POST', '/master-data', { type: 'religion', name: 'hindu' }))).toBe(422) // same name in any case
    expect(await status(call('POST', '/master-data', { type: 'caste', name: 'Kapu' }))).toBe(422) // a caste needs its religion
    expect(await status(call('POST', '/master-data', { type: 'caste', name: 'Kapu', parent_id: parsi.id }))).toBe(422) // the religion is disabled
    expect(await status(call('POST', '/master-data', { type: 'location', name: 'Secunderabad', parent_id: hyd.id }))).toBe(422) // a city cannot hold a city
    expect(await status(call('POST', '/master-data', { type: 'education', name: 'LLB', parent_id: hindu.id }))).toBe(422) // this list has no parent
    expect((await call('POST', '/master-data', { type: 'caste', name: 'Kapu', parent_id: hindu.id })).name).toBe('Kapu')
    expect(await status(call('POST', '/master-data', { type: 'caste', name: 'KAPU', parent_id: hindu.id }))).toBe(422)
    expect(await status(call('POST', '/master-data', { type: 'caste', name: 'Reddy', parent_id: (await byName('religion', 'Jain')).id }))).toBe(0) // the same name under another religion is fine
    expect((await call('POST', '/master-data', { type: 'location', name: 'Secunderabad', parent_id: telangana.id })).parent.name).toBe('Telangana')
  }, T)

  it('master data: renaming refuses duplicates and stale versions, and keeps members on the renamed value', async () => {
    await signIn('superadmin@example.com')
    const v = await byName('education', 'MCA')
    expect(await status(call('PATCH', `/master-data/${v.id}`, { action: 'edit', name: 'mba' }, { ifMatch: String(v.version) }))).toBe(422)
    expect(await status(call('PATCH', `/master-data/${v.id}`, { action: 'edit', name: 'M.C.A.' }, { ifMatch: String(v.version + 4) }))).toBe(409)
    const r = await call('PATCH', `/master-data/${v.id}`, { action: 'edit', name: 'M.C.A.' }, { ifMatch: String(v.version) })
    expect(r.name).toBe('M.C.A.')
    expect(r.in_use).toBe(v.in_use) // members keep the value, they just see the new name
    expect(r.version).toBe(v.version + 1)
  }, T)

  it('master data: a value in use can never be deleted, an unused one can, and deleting needs a reason', async () => {
    await signIn('superadmin@example.com')
    const used = await byName('religion', 'Christian'), unused = await byName('occupation', 'Astronaut')
    expect(used.in_use).toBeGreaterThan(0)
    expect(await status(call('DELETE', `/master-data/${used.id}`, { reason: 'Cleaning up the list' }))).toBe(409)
    expect(await status(call('DELETE', `/master-data/${unused.id}`, { reason: '' }))).toBe(422)
    await call('DELETE', `/master-data/${unused.id}`, { reason: 'Nobody uses it and it was a joke entry' })
    expect(await byName('occupation', 'Astronaut')).toBeUndefined()
    const hindu = await byName('religion', 'Jewish')
    await call('POST', '/master-data', { type: 'caste', name: 'Temporary', parent_id: hindu.id })
    expect(await status(call('DELETE', `/master-data/${hindu.id}`, { reason: 'Parent still has values under it' }))).toBe(409) // has children
  }, T)

  it('master data: disabling needs a reason and an empty parent, enabling needs an active parent', async () => {
    await signIn('superadmin@example.com')
    const edu = await byName('education', 'Diploma')
    expect(await status(call('PATCH', `/master-data/${edu.id}`, { action: 'disable', reason: '' }, { ifMatch: String(edu.version) }))).toBe(422)
    const off = await call('PATCH', `/master-data/${edu.id}`, { action: 'disable', reason: 'No longer offered here' }, { ifMatch: String(edu.version) })
    expect(off.status).toBe('disabled')
    expect(off.in_use).toBe(edu.in_use) // members who already use it keep it
    expect(await status(call('PATCH', `/master-data/${edu.id}`, { action: 'disable', reason: 'Second attempt here' }))).toBe(409)
    expect((await call('PATCH', `/master-data/${edu.id}`, { action: 'enable' })).status).toBe('active')
    const hindu = await byName('religion', 'Hindu')
    expect(await status(call('PATCH', `/master-data/${hindu.id}`, { action: 'disable', reason: 'Its castes are still active' }))).toBe(409)
    const jewish = await byName('religion', 'Jewish'), child = await byName('caste', 'Temporary') // added by the delete test above
    await call('PATCH', `/master-data/${child.id}`, { action: 'disable', reason: 'Not needed any more' })
    const parentOff = await call('PATCH', `/master-data/${jewish.id}`, { action: 'disable', reason: 'No castes left to show' }) // allowed now that its values are disabled
    expect(parentOff.status).toBe('disabled')
    expect(await status(call('PATCH', `/master-data/${child.id}`, { action: 'enable' }))).toBe(409) // the parent is disabled
    await call('PATCH', `/master-data/${jewish.id}`, { action: 'enable' })
    expect((await call('PATCH', `/master-data/${child.id}`, { action: 'enable' })).status).toBe('active')
  }, T)

  it('master data: merging moves the members to the value you keep, and only for matching values', async () => {
    await signIn('superadmin@example.com')
    const dup = await byName('education', 'B Tech'), keep = await byName('education', 'B.Tech'), mba = await byName('education', 'MBA')
    expect(await status(call('POST', `/master-data/${dup.id}/merge`, { into_id: dup.id, reason: 'Merging into itself' }))).toBe(422)
    expect(await status(call('POST', `/master-data/${dup.id}/merge`, { into_id: (await byName('occupation', 'Doctor')).id, reason: 'Another list entirely' }))).toBe(422)
    expect(await status(call('POST', `/master-data/${dup.id}/merge`, { into_id: keep.id, reason: '' }))).toBe(422)
    const out = await call('POST', `/master-data/${dup.id}/merge`, { into_id: keep.id, reason: 'Same degree, different spelling' }, { ifMatch: String(dup.version) })
    expect(out.moved).toBe(dup.in_use)
    expect(out.in_use).toBe(keep.in_use + dup.in_use)
    expect(await byName('education', 'B Tech')).toBeUndefined() // the duplicate is gone
    expect(mba.in_use).toBe((await byName('education', 'MBA')).in_use) // others are untouched
    const bang = await byName('location', 'Bangalore'), mumbai = await byName('location', 'Mumbai')
    expect(await status(call('POST', `/master-data/${bang.id}/merge`, { into_id: mumbai.id, reason: 'Different state, not allowed' }))).toBe(422) // a different parent
    const roman = await byName('caste', 'Roman Catholics'), hinduBrahmin = await byName('caste', 'Brahmin')
    expect(await status(call('POST', `/master-data/${roman.id}/merge`, { into_id: hinduBrahmin.id, reason: 'Different religion entirely' }))).toBe(422)
    expect((await call('GET', '/audit-logs?action=masterdata.merge&page_size=100')).total).toBeGreaterThan(0)
  }, T)

  const getSettings = () => call('GET', '/settings')

  it('settings: SuperAdmin only, with weights that add up to 100', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('GET', '/settings'))).toBe(403)
    expect(await status(call('GET', '/settings/history'))).toBe(403)
    await signIn('superadmin@example.com')
    const s = await getSettings()
    expect(Object.keys(s).sort()).toEqual(['flags', 'interest', 'uploads', 'weights'])
    expect(s.weights.total).toBe(100)
    expect(s.weights.items.reduce((n: number, f: any) => n + f.value, 0)).toBe(100)
    expect(s.flags.items.filter((f: any) => f.critical).map((f: any) => f.key).sort()).toEqual(['maintenance_mode', 'premium_purchases'])
  }, T)

  it('settings: weights cannot be saved unless they add up to exactly 100', async () => {
    await signIn('superadmin@example.com')
    const w = (await getSettings()).weights
    const values = Object.fromEntries(w.items.map((f: any) => [f.key, f.value]))
    const bump = (k: string, d: number) => ({ ...values, [k]: values[k] + d })
    expect(await status(call('PATCH', '/settings/weights', { values: bump('location', 5), reason: 'Location matters more' }, { ifMatch: String(w.version) }))).toBe(422) // adds up to 105
    expect(await status(call('PATCH', '/settings/weights', { values: bump('location', -5), reason: 'Location matters less' }, { ifMatch: String(w.version) }))).toBe(422) // adds up to 95
    expect(await status(call('PATCH', '/settings/weights', { values: { ...values, horoscope: -5, location: 35 }, reason: 'Negative weight' }, { ifMatch: String(w.version) }))).toBe(422)
    expect(await status(call('PATCH', '/settings/weights', { values: { ...values, horoscope: 'lots' }, reason: 'Not a number' }, { ifMatch: String(w.version) }))).toBe(422)
    expect(await status(call('PATCH', '/settings/weights', { values, reason: 'Changing nothing here' }, { ifMatch: String(w.version) }))).toBe(422) // nothing changed
    expect((await getSettings()).weights.version).toBe(w.version) // none of the refused saves went through
    const next = { ...values, location: values.location + 5, family: values.family - 5 } // still 100
    expect(await status(call('PATCH', '/settings/weights', { values: next, reason: '' }, { ifMatch: String(w.version) }))).toBe(422) // needs a reason
    expect(await status(call('PATCH', '/settings/weights', { values: next, reason: 'Distance matters more now' }, { ifMatch: String(w.version + 3) }))).toBe(409) // someone else changed it
    const saved = await call('PATCH', '/settings/weights', { values: next, reason: 'Distance matters more now' }, { ifMatch: String(w.version) })
    expect(saved.version).toBe(w.version + 1)
    expect(saved.changes).toBe(2)
    expect((await getSettings()).weights.total).toBe(100)
  }, T)

  it('settings: every flag change needs a reason, and switches that stop sales or sign-ups need a fresh code', async () => {
    await signIn('superadmin@example.com')
    const f = (await getSettings()).flags
    expect(await status(call('PATCH', '/settings/flags', { changes: { welcome_boost: false }, reason: '' }, { ifMatch: String(f.version) }))).toBe(422)
    expect(await status(call('PATCH', '/settings/flags', { changes: { not_a_flag: true }, reason: 'Unknown flag here' }, { ifMatch: String(f.version) }))).toBe(422)
    expect(await status(call('PATCH', '/settings/flags', { changes: { welcome_boost: true }, reason: 'Already on, no change' }, { ifMatch: String(f.version) }))).toBe(422) // nothing changed
    expect(await status(call('PATCH', '/settings/flags', { changes: { maintenance_mode: true }, reason: 'Planned maintenance tonight' }, { ifMatch: String(f.version) }))).toBe(422) // needs a code
    expect(await status(call('PATCH', '/settings/flags', { changes: { premium_purchases: false }, reason: 'Payment provider is down', totp: '000000' }, { ifMatch: String(f.version) }))).toBe(422) // wrong code
    const plain = await call('PATCH', '/settings/flags', { changes: { welcome_boost: false }, reason: 'Boost is not helping' }, { ifMatch: String(f.version) }) // no code needed
    expect(plain.changes).toBe(1)
    const v2 = (await getSettings()).flags.version
    await call('PATCH', '/settings/flags', { changes: { maintenance_mode: true }, reason: 'Planned maintenance tonight', totp: DEMO_TOTP }, { ifMatch: String(v2) })
    const after = (await getSettings()).flags
    expect(after.items.find((x: any) => x.key === 'maintenance_mode').enabled).toBe(true)
    expect(after.items.find((x: any) => x.key === 'welcome_boost').enabled).toBe(false)
    await call('PATCH', '/settings/flags', { changes: { maintenance_mode: false, welcome_boost: true }, reason: 'Maintenance finished', totp: DEMO_TOTP }, { ifMatch: String(after.version) })
  }, T)

  it('settings: limits are checked against their ranges, and photo types must include at least one', async () => {
    await signIn('superadmin@example.com')
    const s = await getSettings()
    const iv = Object.fromEntries(s.interest.items.map((f: any) => [f.key, f.value])), uv = Object.fromEntries(s.uploads.items.map((f: any) => [f.key, f.value]))
    expect(await status(call('PATCH', '/settings/interest', { values: { ...iv, free_interests_per_day: 0 }, reason: 'Too low to be valid' }, { ifMatch: String(s.interest.version) }))).toBe(422)
    expect(await status(call('PATCH', '/settings/interest', { values: { ...iv, interest_expiry_days: 400 }, reason: 'Too high to be valid' }, { ifMatch: String(s.interest.version) }))).toBe(422)
    expect(await status(call('PATCH', '/settings/interest', { values: { ...iv, free_interests_per_day: 7 }, reason: 'Slightly more room' }, { ifMatch: String(s.interest.version) }))).toBe(0)
    expect(await status(call('PATCH', '/settings/uploads', { values: { ...uv, max_photo_mb: 25 }, photo_types: ['JPEG'], reason: 'Far too large a limit' }, { ifMatch: String(s.uploads.version) }))).toBe(422)
    expect(await status(call('PATCH', '/settings/uploads', { values: uv, photo_types: [], reason: 'No photo types at all' }, { ifMatch: String(s.uploads.version) }))).toBe(422)
    expect(await status(call('PATCH', '/settings/uploads', { values: uv, photo_types: ['GIF'], reason: 'Not an allowed type' }, { ifMatch: String(s.uploads.version) }))).toBe(422)
    const ok = await call('PATCH', '/settings/uploads', { values: { ...uv, max_photos_per_profile: 8 }, photo_types: ['JPEG', 'PNG', 'WebP'], reason: 'Allow WebP and more photos' }, { ifMatch: String(s.uploads.version) })
    expect(ok.changes).toBe(2)
    expect((await getSettings()).uploads.photo_types.value).toEqual(['JPEG', 'PNG', 'WebP'])
  }, T)

  it('settings: every saved change appears in the history, newest first, and in the audit log', async () => {
    await signIn('superadmin@example.com')
    const all = (await call('GET', '/settings/history?page_size=100')).items
    const times = all.map((h: any) => h.at)
    expect(times).toEqual([...times].sort().reverse())
    expect(all.some((h: any) => h.section === 'weights' && /Distance matters more now/.test(h.reason))).toBe(true)
    const w = (await call('GET', '/settings/history?section=weights&page_size=100')).items
    expect(w.length).toBeGreaterThan(0)
    expect(w.every((h: any) => h.section === 'weights')).toBe(true)
    expect(w[0].changes[0]).toEqual(expect.objectContaining({ label: expect.any(String), from: expect.stringMatching(/%$/), to: expect.stringMatching(/%$/) }))
    expect((await call('GET', '/audit-logs?action=settings.update&page_size=100')).total).toBeGreaterThanOrEqual(5)
  }, T)

  it('account: every role sees only their own account, with exactly one current session', async () => {
    for (const [email, role] of [['superadmin@example.com', 'superadmin'], ['moderator@example.com', 'moderator'], ['tenant@example.com', 'tenant_moderator']]) {
      await signIn(email!)
      const a = await call('GET', '/account')
      expect(a.profile.role).toBe(role)
      expect(a.two_fa.enabled).toBe(true)
      expect(a.sessions.filter((x: any) => x.current)).toHaveLength(1)
    }
    expect((await call('GET', '/account')).profile.tenant.name).toBeTruthy() // the Tenant Moderator's own tenant
  }, T)

  it('account: changing the password needs the current password and a fresh code, signs out other devices, and the old password stops working', async () => {
    await signIn('moderator@example.com')
    const ok = { current_password: DEMO_PASSWORD, new_password: 'a-brand-new-passphrase', totp: DEMO_TOTP }
    expect(await status(call('POST', '/account/password', { ...ok, current_password: 'not-my-password' }))).toBe(422)
    expect(await status(call('POST', '/account/password', { ...ok, new_password: 'short' }))).toBe(422)
    expect(await status(call('POST', '/account/password', { ...ok, new_password: DEMO_PASSWORD }))).toBe(422) // same as before
    expect(await status(call('POST', '/account/password', { ...ok, totp: '000000' }))).toBe(422)
    expect((await call('GET', '/account')).sessions.length).toBeGreaterThan(1) // none of the refused tries touched anything
    const r = await call('POST', '/account/password', ok)
    expect(r.revoked_sessions).toBeGreaterThan(0)
    expect((await call('GET', '/account')).sessions.map((x: any) => x.current)).toEqual([true])
    await call('POST', '/auth/logout')
    expect(await status(call('POST', '/auth/login', { email: 'moderator@example.com', password: DEMO_PASSWORD }))).toBe(401) // the old password no longer works
    const l = await call('POST', '/auth/login', { email: 'moderator@example.com', password: ok.new_password })
    await call('POST', '/auth/mfa/verify', { mfa_token: l.mfa_token, code: DEMO_TOTP })
    await call('POST', '/account/password', { current_password: ok.new_password, new_password: DEMO_PASSWORD, totp: DEMO_TOTP }) // put it back for the other tests
    expect((await call('GET', '/audit-logs?action=account.change_password&page_size=100')).total).toBeGreaterThanOrEqual(2)
  }, T)

  it('account: new recovery codes need a fresh code, and replacing the authenticator needs the new app to prove itself', async () => {
    await signIn('tenant@example.com')
    expect(await status(call('POST', '/account/recovery-codes', { totp: '000000' }))).toBe(422)
    const codes = (await call('POST', '/account/recovery-codes', { totp: DEMO_TOTP })).recovery_codes
    expect(codes).toHaveLength(8)
    expect(new Set(codes).size).toBe(8)
    expect(await status(call('POST', '/account/authenticator/start', { totp: '000000' }))).toBe(422)
    const before = (await call('GET', '/account')).two_fa.enrolled_at
    const e = await call('POST', '/account/authenticator/start', { totp: DEMO_TOTP })
    expect(e.otpauth_uri).toContain('otpauth://totp/')
    expect((await call('GET', '/account')).two_fa.enrolled_at).toBe(before) // nothing changes until the new app is confirmed
    expect(await status(call('POST', '/account/authenticator/confirm', { enrolment_token: e.enrolment_token, code: '111111' }))).toBe(422)
    expect(await status(call('POST', '/account/authenticator/confirm', { enrolment_token: 'enrol-nope', code: DEMO_TOTP }))).toBe(404)
    await call('POST', '/account/authenticator/confirm', { enrolment_token: e.enrolment_token, code: DEMO_TOTP })
    expect((await call('GET', '/account')).two_fa.enrolled_at >= before).toBe(true)
    expect(await status(call('POST', '/account/authenticator/confirm', { enrolment_token: e.enrolment_token, code: DEMO_TOTP }))).toBe(404) // the setup can only be finished once
  }, T)

  it('account: you can sign out other devices one by one or all at once, but not the one you are using', async () => {
    await signIn('superadmin@example.com')
    const s = (await call('GET', '/account')).sessions
    const other = s.find((x: any) => !x.current)
    expect(other).toBeDefined()
    expect(await status(call('DELETE', '/account/sessions/sess_current'))).toBe(422)
    expect(await status(call('DELETE', '/account/sessions/sess_nope'))).toBe(404)
    await call('DELETE', `/account/sessions/${other.id}`)
    expect((await call('GET', '/account')).sessions.some((x: any) => x.id === other.id)).toBe(false)
    expect(await status(call('DELETE', `/account/sessions/${other.id}`))).toBe(404) // already gone
    const rest = await call('POST', '/account/sessions/revoke-others', {})
    expect(rest.revoked).toBe(s.length - 2)
    expect((await call('GET', '/account')).sessions.map((x: any) => x.current)).toEqual([true])
    expect((await call('GET', '/audit-logs?action=account.revoke_session&page_size=100')).total).toBeGreaterThan(0)
  }, T)

  const tenants = async (extra = '') => (await call('GET', `/tenants?page_size=100${extra}`)).items
  const brand = { display_name: 'Chennai Matrimony', primary_color: '#8E1B4B', tagline: 'Families of Chennai' }

  it('tenants: SuperAdmin only, with member counts and moderators taken from the real records', async () => {
    await signIn('moderator@example.com')
    expect(await status(call('GET', '/tenants'))).toBe(403)
    await signIn('superadmin@example.com')
    const list = await tenants()
    const everyone = [...(await call('GET', '/users?page_size=100&page=1')).items, ...(await call('GET', '/users?page_size=100&page=2')).items]
    for (const t of list) expect(t.user_count).toBe(everyone.filter((u: any) => u.tenant?.id === t.id).length)
    expect(list.find((t: any) => t.id === 't1').moderators.map((m: any) => m.name)).toContain('Meera Nair')
    expect(list.find((t: any) => t.id === 't2').moderators.map((m: any) => m.name)).toContain('Imran Shaikh')
    const names = list.map((t: any) => t.name.toLowerCase())
    expect(names).toEqual([...names].sort())
  }, T)

  it('tenants: creating checks the name and the colour, including enough contrast for white text', async () => {
    await signIn('superadmin@example.com')
    const ok = { name: 'Chennai Community', ...brand }
    expect(await status(call('POST', '/tenants', { ...ok, name: 'C' }))).toBe(422)
    expect(await status(call('POST', '/tenants', { ...ok, name: 'hyderabad community' }))).toBe(422) // same name in any case
    expect(await status(call('POST', '/tenants', { ...ok, primary_color: 'maroon' }))).toBe(422)
    expect(await status(call('POST', '/tenants', { ...ok, primary_color: '#FFFF00' }))).toBe(422) // yellow: white text would be unreadable
    expect(await status(call('POST', '/tenants', { ...ok, primary_color: '#9CA3AF' }))).toBe(422) // light grey too
    expect(await status(call('POST', '/tenants', { ...ok, tagline: 'x'.repeat(81) }))).toBe(422)
    const created = await call('POST', '/tenants', { ...ok, primary_color: '#8e1b4b' })
    expect(created.branding.primary_color).toBe('#8E1B4B')
    expect(created.user_count).toBe(0)
    expect(created.moderators).toEqual([])
    expect(created.status).toBe('active')
  }, T)

  it('tenants: editing refuses stale versions and duplicate names', async () => {
    await signIn('superadmin@example.com')
    const t = (await tenants()).find((x: any) => x.name === 'Chennai Community')
    const edit = { name: 'Chennai Community', display_name: 'Namma Chennai', primary_color: '#1B5E7A', tagline: 'Chennai, together' }
    expect(await status(call('PATCH', `/tenants/${t.id}`, edit, { ifMatch: String(t.version + 2) }))).toBe(409)
    expect(await status(call('PATCH', `/tenants/${t.id}`, { ...edit, name: 'Bengaluru Community' }, { ifMatch: String(t.version) }))).toBe(422)
    const saved = await call('PATCH', `/tenants/${t.id}`, edit, { ifMatch: String(t.version) })
    expect(saved.branding.display_name).toBe('Namma Chennai')
    expect(saved.version).toBe(t.version + 1)
  }, T)

  it('tenants: a suspended tenant takes no new staff, and can be reactivated', async () => {
    await signIn('superadmin@example.com')
    const t = (await tenants()).find((x: any) => x.name === 'Chennai Community')
    expect(await status(call('PATCH', `/tenants/${t.id}`, { action: 'suspend', reason: '' }))).toBe(422)
    const off = await call('PATCH', `/tenants/${t.id}`, { action: 'suspend', reason: 'Agreement ended' })
    expect(off.status).toBe('suspended')
    expect(off.suspended_reason).toBe('Agreement ended')
    expect(await status(call('PATCH', `/tenants/${t.id}`, { action: 'suspend', reason: 'Second attempt here' }))).toBe(409)
    expect((await tenants('&status=active')).some((x: any) => x.id === t.id)).toBe(false) // not offered when choosing a tenant
    expect(await status(call('POST', '/staff/invite', { name: 'Test Person', email: 'test.person@example.com', role: 'tenant_moderator', tenant_id: t.id }))).toBe(422)
    expect(await status(call('POST', `/tenants/${t.id}/moderators`, { staff_id: 'u5', reason: 'Tenant is suspended', totp: DEMO_TOTP }))).toBe(409)
    const on = await call('PATCH', `/tenants/${t.id}`, { action: 'reactivate' })
    expect(on.status).toBe('active')
    expect(on.suspended_reason).toBeNull()
  }, T)

  it('tenants: assigning a moderator is a role change, so it needs a reason and a fresh code, and only fits the right people', async () => {
    await signIn('superadmin@example.com')
    const t = (await tenants()).find((x: any) => x.name === 'Chennai Community')
    expect(await status(call('POST', `/tenants/${t.id}/moderators`, { staff_id: 'u5', reason: '', totp: DEMO_TOTP }))).toBe(422)
    expect(await status(call('POST', `/tenants/${t.id}/moderators`, { staff_id: 'u5', reason: 'Runs the Chennai team', totp: '000000' }))).toBe(422)
    expect(await status(call('POST', `/tenants/${t.id}/moderators`, { staff_id: 'u1', reason: 'A SuperAdmin cannot be one', totp: DEMO_TOTP }))).toBe(422)
    expect(await status(call('POST', `/tenants/${t.id}/moderators`, { staff_id: 'u7', reason: 'This account is disabled', totp: DEMO_TOTP }))).toBe(422) // disabled account
    expect(await status(call('POST', `/tenants/${t.id}/moderators`, { staff_id: 'nobody', reason: 'There is no such person', totp: DEMO_TOTP }))).toBe(422)
    const done = await call('POST', `/tenants/${t.id}/moderators`, { staff_id: 'u5', reason: 'Runs the Chennai team', totp: DEMO_TOTP })
    expect(done.moderators.map((m: any) => m.name)).toContain('Divya Reddy')
    const staff = (await call('GET', '/staff?page_size=100')).items.find((x: any) => x.id === 'u5')
    expect(staff.role).toBe('tenant_moderator')
    expect(staff.tenant.id).toBe(t.id)
    expect(await status(call('POST', `/tenants/${t.id}/moderators`, { staff_id: 'u5', reason: 'Already assigned here', totp: DEMO_TOTP }))).toBe(409)
    const moved = await call('POST', '/tenants/t2/moderators', { staff_id: 'u5', reason: 'Moving to Bengaluru', totp: DEMO_TOTP }) // a Tenant Moderator can move
    expect(moved.moderators.map((m: any) => m.name)).toContain('Divya Reddy')
    expect((await tenants()).find((x: any) => x.id === t.id).moderators.map((m: any) => m.name)).not.toContain('Divya Reddy')
    expect((await call('GET', '/audit-logs?action=tenant.assign_moderator&page_size=100')).total).toBeGreaterThanOrEqual(2)
    const s2 = (await call('GET', '/staff?page_size=100')).items.find((x: any) => x.id === 'u5') // put her back for any later tests
    await call('PATCH', '/staff/u5', { role: 'moderator', tenant_id: null, reason: 'Back to the central team', totp: DEMO_TOTP }, { ifMatch: String(s2.version) })
  }, T)
})
