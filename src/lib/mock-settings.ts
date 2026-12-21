/** DEV ONLY: mock settings. Compatibility weights must add up to exactly 100 before they can be saved (documentation). */
import { NOT_HANDLED, type Ctx } from './mock-users'

const day = 86_400_000
type Section = 'flags' | 'weights' | 'interest' | 'uploads'
interface Field { key: string; label: string; hint: string; min: number; max: number; unit: string }

const FLAGS = [
  { key: 'parent_access', label: 'Parent access', description: 'Parents can sign in and see the profiles they are linked to.', critical: false },
  { key: 'welcome_boost', label: 'Welcome boost', description: 'New members get extra visibility for their first week.', critical: false },
  { key: 'tenants', label: 'Tenants (Phase 3)', description: 'Community tenants and Tenant Moderators. Keep off until Phase 3.', critical: false },
  { key: 'premium_purchases', label: 'Premium purchases', description: 'Members can buy plans. Turning this off stops all new sales.', critical: true },
  { key: 'maintenance_mode', label: 'Maintenance mode', description: 'Shows a maintenance message and blocks sign-ups. Members already signed in keep using the app.', critical: true },
]
const WEIGHTS: Field[] = [
  { key: 'religion_caste', label: 'Religion and caste', hint: 'How well beliefs and community match', min: 0, max: 100, unit: '%' },
  { key: 'education_work', label: 'Education and work', hint: 'Education level and occupation', min: 0, max: 100, unit: '%' },
  { key: 'location', label: 'Location', hint: 'How close the two members live', min: 0, max: 100, unit: '%' },
  { key: 'horoscope', label: 'Horoscope', hint: 'Star and sign compatibility', min: 0, max: 100, unit: '%' },
  { key: 'lifestyle', label: 'Lifestyle and interests', hint: 'Habits, food and hobbies', min: 0, max: 100, unit: '%' },
  { key: 'family', label: 'Family background', hint: 'Family type and values', min: 0, max: 100, unit: '%' },
  { key: 'age_height', label: 'Age and height', hint: 'Preferred ranges', min: 0, max: 100, unit: '%' },
]
const INTEREST: Field[] = [
  { key: 'free_interests_per_day', label: 'Interests a free member can send each day', hint: 'Premium plans set their own limits', min: 1, max: 50, unit: '' },
  { key: 'free_contact_views_per_month', label: 'Contact views a free member gets each month', hint: 'Zero means none', min: 0, max: 20, unit: '' },
  { key: 'max_pending_interests', label: 'Most interests that can wait for an answer', hint: 'Per member, sent but not yet answered', min: 1, max: 100, unit: '' },
  { key: 'interest_expiry_days', label: 'Days before an unanswered interest expires', hint: 'Then the sender gets the slot back', min: 1, max: 90, unit: 'days' },
]
const UPLOADS: Field[] = [
  { key: 'max_photos_per_profile', label: 'Photos on a profile', hint: 'Most photos one member can have', min: 1, max: 12, unit: '' },
  { key: 'max_photo_mb', label: 'Largest photo', hint: 'In megabytes', min: 1, max: 10, unit: 'MB' },
  { key: 'max_document_mb', label: 'Largest ID document', hint: 'In megabytes', min: 1, max: 10, unit: 'MB' },
]
const PHOTO_TYPES = ['JPEG', 'PNG', 'WebP']

const state = {
  flags: { version: 1, values: { parent_access: true, welcome_boost: true, tenants: false, premium_purchases: true, maintenance_mode: false } as Record<string, boolean> },
  weights: { version: 1, values: { religion_caste: 25, education_work: 15, location: 15, horoscope: 15, lifestyle: 10, family: 10, age_height: 10 } as Record<string, number> },
  interest: { version: 1, values: { free_interests_per_day: 5, free_contact_views_per_month: 3, max_pending_interests: 20, interest_expiry_days: 30 } as Record<string, number> },
  uploads: { version: 1, values: { max_photos_per_profile: 6, max_photo_mb: 5, max_document_mb: 5 } as Record<string, number>, photoTypes: ['JPEG', 'PNG'] },
}
interface Change { key: string; label: string; from: string; to: string }
interface Hist { id: string; at: number; actor: string; section: Section; reason: string; changes: Change[] }
const history: Hist[] = []
let hseq = 1
const addHist = (actor: string, section: Section, reason: string, changes: Change[], at = Date.now()) => history.push({ id: `h${hseq++}`, at, actor, section, reason, changes })
addHist('Asha Rao', 'uploads', 'Photos were too large for slow connections', [{ key: 'max_photo_mb', label: 'Largest photo', from: '8 MB', to: '5 MB' }], Date.now() - 40 * day)
addHist('Rohit Verma', 'weights', 'Horoscope matters more to most families', [{ key: 'horoscope', label: 'Horoscope', from: '10%', to: '15%' }, { key: 'lifestyle', label: 'Lifestyle and interests', from: '15%', to: '10%' }], Date.now() - 21 * day)
addHist('Asha Rao', 'interest', 'Reduce spam from new free accounts', [{ key: 'free_interests_per_day', label: 'Interests a free member can send each day', from: '10', to: '5' }], Date.now() - 12 * day)
addHist('Asha Rao', 'flags', 'Parents can now sign in', [{ key: 'parent_access', label: 'Parent access', from: 'Off', to: 'On' }], Date.now() - 9 * day)

const fmt = (f: Field, v: number) => `${v}${f.unit === '%' ? '%' : f.unit ? ` ${f.unit}` : ''}`
const iso = (t: number) => new Date(t).toISOString()

export function handleSettings(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  if (!route.startsWith('/settings')) return NOT_HANDLED
  const { user, fail } = ctx
  if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
  let m: RegExpMatchArray | null
  const checkVersion = (v: number) => { if (ctx.ifMatch !== undefined && ctx.ifMatch !== String(v)) throw fail(409, 'CONFLICT', 'These settings were changed by someone else. Reload to see the latest.') } // no silent overwrites

  if (method === 'GET' && route === '/settings') {
    const num = (fs: Field[], vals: Record<string, number>) => fs.map((f) => ({ ...f, value: vals[f.key]! }))
    return {
      flags: { version: state.flags.version, items: FLAGS.map((f) => ({ ...f, enabled: state.flags.values[f.key]! })) },
      weights: { version: state.weights.version, items: num(WEIGHTS, state.weights.values), total: Object.values(state.weights.values).reduce((a, c) => a + c, 0) },
      interest: { version: state.interest.version, items: num(INTEREST, state.interest.values) },
      uploads: { version: state.uploads.version, items: num(UPLOADS, state.uploads.values), photo_types: { options: PHOTO_TYPES, value: state.uploads.photoTypes } },
    }
  }
  if (method === 'GET' && route === '/settings/history') {
    const sec = p.get('section')
    const rows = history.filter((h) => !sec || h.section === sec).map((h) => ({ id: h.id, at: iso(h.at), actor: h.actor, section: h.section, reason: h.reason, changes: h.changes }))
    return ctx.page(rows, p, (r, k) => String((r as unknown as Record<string, unknown>)[k] ?? ''), '-at')
  }
  if (method === 'PATCH' && (m = route.match(/^\/settings\/(flags|weights|interest|uploads)$/))) {
    const section = m[1] as Section
    checkVersion(state[section].version)
    const changes: Change[] = []
    const numeric = (fields: Field[], current: Record<string, number>, incoming: unknown) => {
      const v = (incoming ?? {}) as Record<string, unknown>, e: Record<string, string> = {}, next = { ...current }
      for (const f of fields) {
        const n = Number(v[f.key]); if (!Number.isInteger(n) || n < f.min || n > f.max) { e[f.key] = `Enter a whole number from ${f.min} to ${f.max}`; continue }
        next[f.key] = n; if (n !== current[f.key]) changes.push({ key: f.key, label: f.label, from: fmt(f, current[f.key]!), to: fmt(f, n) })
      }
      return { e, next }
    }
    const commit = () => { state[section].version++; addHist(user.name, section, String(b.reason), changes); ctx.log('settings.update', `settings:${section}`, `${changes.map((c) => `${c.label}: ${c.from} to ${c.to}`).join('; ')}. ${b.reason}`); return { version: state[section].version, changes: changes.length } }

    if (section === 'flags') {
      const v = (b.changes ?? {}) as Record<string, unknown>
      for (const k of Object.keys(v)) if (!FLAGS.some((f) => f.key === k) || typeof v[k] !== 'boolean') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { [k]: 'Unknown setting' })
      for (const f of FLAGS) if (f.key in v && v[f.key] !== state.flags.values[f.key]) changes.push({ key: f.key, label: f.label, from: state.flags.values[f.key] ? 'On' : 'Off', to: v[f.key] ? 'On' : 'Off' })
      if (!changes.length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { reason: 'Nothing was changed' })
      ctx.needReason(b)
      if (changes.some((c) => FLAGS.find((f) => f.key === c.key)!.critical)) ctx.needTotp(b) // switches that stop sales or sign-ups need a fresh code
      for (const c of changes) state.flags.values[c.key] = c.to === 'On'
      return commit()
    }
    if (section === 'weights') {
      const { e, next } = numeric(WEIGHTS, state.weights.values, b.values)
      if (Object.keys(e).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', e)
      const total = Object.values(next).reduce((a, c) => a + c, 0)
      if (total !== 100) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { total: `The weights must add up to 100. They add up to ${total}` })
      if (!changes.length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { reason: 'Nothing was changed' })
      ctx.needReason(b); state.weights.values = next
      return commit()
    }
    if (section === 'interest') {
      const { e, next } = numeric(INTEREST, state.interest.values, b.values)
      if (Object.keys(e).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', e)
      if (!changes.length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { reason: 'Nothing was changed' })
      ctx.needReason(b); state.interest.values = next
      return commit()
    }
    const { e, next } = numeric(UPLOADS, state.uploads.values, b.values)
    const types = Array.isArray(b.photo_types) ? (b.photo_types as unknown[]).map(String) : []
    if (types.length === 0 || types.some((t) => !PHOTO_TYPES.includes(t))) e.photo_types = 'Allow at least one of JPEG, PNG or WebP'
    if (Object.keys(e).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', e)
    const was = state.uploads.photoTypes.join(', '), now = PHOTO_TYPES.filter((t) => types.includes(t)).join(', ')
    if (was !== now) changes.push({ key: 'photo_types', label: 'Photo types allowed', from: was, to: now })
    if (!changes.length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { reason: 'Nothing was changed' })
    ctx.needReason(b); state.uploads.values = next; state.uploads.photoTypes = PHOTO_TYPES.filter((t) => types.includes(t))
    return commit()
  }
  return NOT_HANDLED
}
