/** DEV ONLY: mock "My account" for every staff role. */
import { DEMO_TOTP } from './demo'
import { NOT_HANDLED, type Ctx } from './mock-users'

const hour = 3_600_000
const minute = 60_000
interface Session { id: string; device: string; ip: string; createdAt: number; lastActiveAt: number }
interface State { passwordChangedAt: number; recoveryLeft: number; enrolledAt: number; sessions: Session[]; pending: Map<string, string> }
const states = new Map<string, State>()
const rid = () => Math.random().toString(36).slice(2, 10)

function stateFor(id: string): State {
  let s = states.get(id)
  if (!s) {
    const now = Date.now()
    s = { passwordChangedAt: now - 45 * 24 * hour, recoveryLeft: 8, enrolledAt: now - 120 * 24 * hour, pending: new Map(), sessions: [
      { id: 'sess_current', device: 'This browser', ip: '203.0.113.24', createdAt: now - 20 * minute, lastActiveAt: now },
      { id: `sess_${rid()}`, device: 'Chrome on Windows', ip: '203.0.113.88', createdAt: now - 5 * hour, lastActiveAt: now - 40 * minute },
      { id: `sess_${rid()}`, device: 'Safari on iPhone', ip: '198.51.100.17', createdAt: now - 26 * hour, lastActiveAt: now - 3 * hour },
    ] }
    states.set(id, s)
  }
  return s
}
const iso = (t: number) => new Date(t).toISOString()

export function handleAccount(method: string, route: string, _p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  if (!route.startsWith('/account')) return NOT_HANDLED
  const { user, fail } = ctx
  const st = stateFor(user.id)
  let m: RegExpMatchArray | null
  const log = (action: string, note = '') => ctx.log(action, `staff:${user.id}`, note)
  const needCode = () => { if (b.totp !== DEMO_TOTP) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { totp: 'That code is not correct' }) }

  if (method === 'GET' && route === '/account') {
    return {
      profile: { id: user.id, name: user.name, role: user.role, tenant: ctx.tenantName(user.tenantId) },
      password: { changed_at: iso(st.passwordChangedAt) },
      two_fa: { enabled: true, enrolled_at: iso(st.enrolledAt), recovery_codes_left: st.recoveryLeft },
      sessions: st.sessions.map((s) => ({ id: s.id, device: s.device, ip: s.ip, created_at: iso(s.createdAt), last_active_at: iso(s.lastActiveAt), current: s.id === 'sess_current' })),
    }
  }
  if (method === 'POST' && route === '/account/password') {
    const e: Record<string, string> = {}
    if (!ctx.account!.checkPassword(String(b.current_password ?? ''))) e.current_password = 'That is not your current password'
    const next = String(b.new_password ?? '')
    if (next.length < 12) e.new_password = 'Use at least 12 characters'
    else if (next === String(b.current_password)) e.new_password = 'Choose a password different from the current one'
    if (b.totp !== DEMO_TOTP) e.totp = 'That code is not correct'
    if (Object.keys(e).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', e)
    ctx.account!.setPassword(next); st.passwordChangedAt = Date.now()
    const revoked = st.sessions.filter((s) => s.id !== 'sess_current').length
    st.sessions = st.sessions.filter((s) => s.id === 'sess_current') // every other device is signed out
    log('account.change_password', `${revoked} other sessions signed out`)
    return { revoked_sessions: revoked }
  }
  if (method === 'POST' && route === '/account/recovery-codes') {
    needCode()
    st.recoveryLeft = 8 // the old codes stop working
    log('account.recovery_codes', 'New recovery codes created')
    return { recovery_codes: Array.from({ length: 8 }, () => `${rid().slice(0, 5)}-${rid().slice(0, 5)}`) }
  }
  if (method === 'POST' && route === '/account/authenticator/start') {
    needCode()
    const token = `enrol-${rid()}`, secret = 'KRSXG5CTMVRXEZLU'
    st.pending.set(token, secret)
    return { enrolment_token: token, secret, otpauth_uri: `otpauth://totp/Matrimony%20Admin:staff-${user.id}?secret=${secret}&issuer=Matrimony%20Admin` }
  }
  if (method === 'POST' && route === '/account/authenticator/confirm') {
    if (!st.pending.has(String(b.enrolment_token))) throw fail(404, 'NOT_FOUND', 'This setup has ended. Start again')
    if (b.code !== DEMO_TOTP) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { code: 'That code is not correct' })
    st.pending.delete(String(b.enrolment_token)); st.enrolledAt = Date.now(); st.recoveryLeft = 8
    log('account.replace_authenticator', 'Authenticator replaced')
    return { recovery_codes_left: st.recoveryLeft }
  }
  if (method === 'POST' && route === '/account/sessions/revoke-others') {
    const revoked = st.sessions.filter((s) => s.id !== 'sess_current').length
    st.sessions = st.sessions.filter((s) => s.id === 'sess_current')
    log('account.revoke_session', `All ${revoked} other sessions`)
    return { revoked }
  }
  if (method === 'DELETE' && (m = route.match(/^\/account\/sessions\/([^/]+)$/))) {
    if (m[1] === 'sess_current') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { session: 'This is the session you are using. Use Sign out instead' })
    const s = st.sessions.find((x) => x.id === m![1])
    if (!s) throw fail(404, 'NOT_FOUND', 'That session has already ended')
    st.sessions = st.sessions.filter((x) => x !== s)
    log('account.revoke_session', s.device)
    return {}
  }
  return NOT_HANDLED
}
