/** DEV ONLY: mock tenants (communities). Hidden behind a feature flag until Phase 3 (documentation). */
import { contrastWithWhite, MIN_TEXT_CONTRAST } from './contrast'
import { NOT_HANDLED, userStore, type Ctx } from './mock-users'

const day = 86_400_000
interface T { id: string; name: string; status: 'active' | 'suspended'; displayName: string; primaryColor: string; tagline: string; version: number; createdAt: number; suspendedReason: string }
const tenants: T[] = [
  { id: 't1', name: 'Hyderabad Community', status: 'active', displayName: 'Hyderabad Matrimony', primaryColor: '#1B5E7A', tagline: 'Families of Hyderabad, together', version: 1, createdAt: Date.now() - 180 * day, suspendedReason: '' },
  { id: 't2', name: 'Bengaluru Community', status: 'active', displayName: 'Namma Bengaluru Matrimony', primaryColor: '#5B3A8E', tagline: 'Find your match in the garden city', version: 1, createdAt: Date.now() - 95 * day, suspendedReason: '' },
]
let seq = 3

/** Used by the rest of the mock: names for badges, and whether a tenant can still take new staff. */
export const tenantStore = {
  byId: (id: string | null) => { const t = tenants.find((x) => x.id === id); return t ? { id: t.id, name: t.name } : null },
  isActive: (id: string) => tenants.find((x) => x.id === id)?.status === 'active',
}

const iso = (t: number) => new Date(t).toISOString()
const HEX = /^#[0-9a-fA-F]{6}$/

export function handleTenants(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  if (!route.startsWith('/tenants')) return NOT_HANDLED
  const { user, fail } = ctx
  if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
  let m: RegExpMatchArray | null
  const find = (id: string) => { const t = tenants.find((x) => x.id === id); if (!t) throw fail(404, 'NOT_FOUND', 'Not found'); return t }
  const checkVersion = (t: T) => { if (ctx.ifMatch !== undefined && ctx.ifMatch !== String(t.version)) throw fail(409, 'CONFLICT', 'This tenant was changed by someone else. Reload to see the latest version.') } // no silent overwrites
  const view = (t: T) => ({
    id: t.id, name: t.name, status: t.status, branding: { display_name: t.displayName, primary_color: t.primaryColor, tagline: t.tagline },
    user_count: userStore.all().filter((u) => u.tenantId === t.id && u.status !== 'deleted').length,
    moderators: (ctx.staff?.list() ?? []).filter((s) => s.role === 'tenant_moderator' && s.tenantId === t.id).map((s) => ({ id: s.id, name: s.name, email: s.email, status: s.status })),
    version: t.version, created_at: iso(t.createdAt), suspended_reason: t.suspendedReason || null,
  })
  const validate = (v: Record<string, unknown>, selfId?: string) => {
    const e: Record<string, string> = {}
    const name = String(v.name ?? '').trim(), display = String(v.display_name ?? '').trim() || name, color = String(v.primary_color ?? ''), tagline = String(v.tagline ?? '').trim()
    if (name.length < 2 || name.length > 60) e.name = 'Use 2 to 60 characters'
    else if (tenants.some((t) => t.id !== selfId && t.name.toLowerCase() === name.toLowerCase())) e.name = 'A tenant with this name already exists'
    if (display.length < 2 || display.length > 40) e.display_name = 'Use 2 to 40 characters'
    if (!HEX.test(color)) e.primary_color = 'Use a six digit colour such as #1B5E7A'
    else if (contrastWithWhite(color) < MIN_TEXT_CONTRAST) e.primary_color = `Too light for white text (contrast ${contrastWithWhite(color).toFixed(1)} to 1, needs ${MIN_TEXT_CONTRAST}). Choose a darker colour` // all text must meet WCAG AA
    if (tagline.length > 80) e.tagline = 'Keep it under 80 characters'
    if (Object.keys(e).length) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', e)
    return { name, displayName: display, primaryColor: color.toUpperCase(), tagline }
  }

  if (method === 'GET' && route === '/tenants') {
    const st = p.get('status'), q = (p.get('q') ?? '').toLowerCase()
    const rows = tenants.filter((t) => (!st || t.status === st) && (!q || t.name.toLowerCase().includes(q))).map(view)
    return ctx.page(rows, p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return typeof v === 'number' ? v : String(v ?? '').toLowerCase() }, 'name')
  }
  if (method === 'POST' && route === '/tenants') {
    const v = validate({ primary_color: '#1B5E7A', ...b })
    const t: T = { id: `t${seq++}`, ...v, status: 'active', version: 1, createdAt: Date.now(), suspendedReason: '' }
    tenants.push(t); ctx.log('tenant.create', `tenant:${t.id}`, `${t.name}. ${b.reason ?? ''}`)
    return view(t)
  }
  if (method === 'PATCH' && (m = route.match(/^\/tenants\/([^/]+)$/))) {
    const t = find(m[1]!), action = b.action ? String(b.action) : 'edit'
    checkVersion(t)
    if (action === 'edit') {
      const v = validate(b, t.id); Object.assign(t, v); t.version++; ctx.log('tenant.edit', `tenant:${t.id}`, `${t.name}. ${b.reason ?? ''}`)
    } else if (action === 'suspend') {
      if (t.status === 'suspended') throw fail(409, 'ALREADY_HANDLED', 'Already suspended')
      ctx.needReason(b); t.status = 'suspended'; t.suspendedReason = String(b.reason); t.version++; ctx.log('tenant.suspend', `tenant:${t.id}`, `${t.name}. ${b.reason}`)
    } else if (action === 'reactivate') {
      if (t.status === 'active') throw fail(409, 'ALREADY_HANDLED', 'Already active')
      t.status = 'active'; t.suspendedReason = ''; t.version++; ctx.log('tenant.reactivate', `tenant:${t.id}`, `${t.name}. ${b.reason ?? ''}`)
    } else throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { action: 'Unknown action' })
    return view(t)
  }
  if (method === 'POST' && (m = route.match(/^\/tenants\/([^/]+)\/moderators$/))) { // making someone a Tenant Moderator is a role change
    const t = find(m[1]!)
    if (t.status !== 'active') throw fail(409, 'TENANT_SUSPENDED', 'This tenant is suspended. Reactivate it first')
    const s = ctx.staff?.list().find((x) => x.id === String(b.staff_id))
    if (!s || s.status !== 'active') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { staff_id: 'Choose an active staff member' })
    if (s.role === 'superadmin') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { staff_id: 'A SuperAdmin cannot be made a Tenant Moderator' })
    if (s.role === 'tenant_moderator' && s.tenantId === t.id) throw fail(409, 'ALREADY_HANDLED', 'Already a Tenant Moderator of this tenant')
    ctx.needReason(b); ctx.needTotp(b)
    const was = s.role === 'tenant_moderator' ? `moved from ${tenantStore.byId(s.tenantId)?.name ?? 'another tenant'}` : 'was a Moderator'
    ctx.staff!.assign(s.id, t.id)
    ctx.log('tenant.assign_moderator', `tenant:${t.id}`, `${s.name} (${was}). ${b.reason}`)
    return view(t)
  }
  return NOT_HANDLED
}
