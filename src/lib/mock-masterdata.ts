/** DEV ONLY: mock master data lists. A value that members use can never be deleted: disable it or merge it into another (documentation). */
import { NOT_HANDLED, type Ctx } from './mock-users'

const day = 86_400_000
const TYPES = ['religion', 'caste', 'location', 'education', 'occupation'] as const
type T = (typeof TYPES)[number]
interface Item { id: string; type: T; name: string; parentId: string | null; status: 'active' | 'disabled'; inUse: number; version: number; updatedAt: number }

const items: Item[] = []
let seq = 1
const add = (type: T, name: string, inUse: number, parent: string | null = null, status: Item['status'] = 'active'): string => {
  const id = `md_${type}_${seq++}`
  items.push({ id, type, name, parentId: parent, status, inUse, version: 1, updatedAt: Date.now() - ((seq * 3) % 90) * day })
  return id
}
const rel = Object.fromEntries([['Hindu', 5120], ['Muslim', 1480], ['Christian', 1210], ['Sikh', 260], ['Jain', 190], ['Buddhist', 45], ['Parsi', 6], ['Other', 30], ['Cristian', 12], ['Jewish', 0]].map(([n, c]) => [n as string, add('religion', n as string, c as number)]))
for (const [n, c, p] of [['Reddy', 900, 'Hindu'], ['Naidu', 650, 'Hindu'], ['Brahmin', 700, 'Hindu'], ['Brahmins', 35, 'Hindu'], ['Kamma', 500, 'Hindu'], ['Vysya', 300, 'Hindu'], ['Yadav', 280, 'Hindu'], ['Sunni', 700, 'Muslim'], ['Shia', 200, 'Muslim'], ['Roman Catholic', 400, 'Christian'], ['Protestant', 300, 'Christian'], ['Roman Catholics', 20, 'Christian'], ['Digambar', 80, 'Jain'], ['Shwetambar', 70, 'Jain'], ['Jat Sikh', 120, 'Sikh']] as [string, number, string][]) add('caste', n, c, rel[p]!)
const st = Object.fromEntries([['Telangana', 3200], ['Andhra Pradesh', 2800], ['Karnataka', 2100], ['Tamil Nadu', 1800], ['Maharashtra', 1500]].map(([n, c]) => [n as string, add('location', n as string, c as number)]))
for (const [n, c, p] of [['Hyderabad', 2400, 'Telangana'], ['Warangal', 200, 'Telangana'], ['Vijayawada', 700, 'Andhra Pradesh'], ['Visakhapatnam', 900, 'Andhra Pradesh'], ['Kadapa', 150, 'Andhra Pradesh'], ['Bengaluru', 1500, 'Karnataka'], ['Bangalore', 40, 'Karnataka'], ['Mysuru', 200, 'Karnataka'], ['Chennai', 1200, 'Tamil Nadu'], ['Coimbatore', 180, 'Tamil Nadu'], ['Pune', 700, 'Maharashtra'], ['Mumbai', 600, 'Maharashtra']] as [string, number, string][]) add('location', n, c, st[p]!)
for (const [n, c] of [['B.Tech', 3000], ['MBBS', 600], ['MBA', 900], ['B.Com', 700], ['M.Sc', 350], ['B.Sc Nursing', 250], ['MCA', 260], ['B Tech', 45], ['Diploma', 400], ['PhD', 120]] as [string, number][]) add('education', n, c)
for (const [n, c] of [['Software engineer', 2800], ['Doctor', 700], ['Teacher', 900], ['Accountant', 500], ['Business owner', 1100], ['Civil engineer', 400], ['Bank officer', 350], ['Lawyer', 200], ['Sofware engineer', 22], ['Astronaut', 0]] as [string, number][]) add('occupation', n, c)
items.find((i) => i.name === 'Parsi')!.status = 'disabled'

const iso = (t: number) => new Date(t).toISOString()
const NAME_OK = /^[\p{L}\p{N} .,'’()/&-]+$/u
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function handleMasterData(method: string, route: string, p: URLSearchParams, b: Record<string, unknown>, ctx: Ctx): unknown {
  if (!route.startsWith('/master-data')) return NOT_HANDLED
  const { user, fail } = ctx
  if (user.role !== 'superadmin') throw fail(403, 'FORBIDDEN', 'Not allowed')
  let m: RegExpMatchArray | null
  const find = (id: string) => { const x = items.find((q) => q.id === id); if (!x) throw fail(404, 'NOT_FOUND', 'Not found'); return x }
  const children = (x: Item) => items.filter((q) => q.parentId === x.id)
  const view = (x: Item) => { const par = x.parentId ? items.find((q) => q.id === x.parentId) : null; return { id: x.id, type: x.type, name: x.name, parent: par ? { id: par.id, name: par.name } : null, status: x.status, in_use: x.inUse, version: x.version, updated_at: iso(x.updatedAt), has_children: children(x).length > 0 } }
  const checkVersion = (x: Item) => { if (ctx.ifMatch !== undefined && ctx.ifMatch !== String(x.version)) throw fail(409, 'CONFLICT', 'This value was changed by someone else. Reload to see the latest version.') } // no silent overwrites
  const touch = (x: Item) => { x.version++; x.updatedAt = Date.now() }
  const nameError = (type: T, parentId: string | null, name: string, selfId?: string): string | null => {
    if (name.length < 2 || name.length > 60) return 'Use 2 to 60 characters'
    if (!NAME_OK.test(name)) return 'Use letters, numbers and simple punctuation only'
    if (items.some((q) => q.id !== selfId && q.type === type && q.parentId === parentId && sameName(q.name, name))) return 'This value already exists here'
    return null
  }

  if (method === 'GET' && route === '/master-data/summary') return Object.fromEntries(TYPES.map((t) => [t, { values: items.filter((i) => i.type === t).length, active: items.filter((i) => i.type === t && i.status === 'active').length }]))
  if (method === 'GET' && route === '/master-data') {
    const type = p.get('type') ?? 'religion', st2 = p.get('status'), par = p.get('parent'), q = (p.get('q') ?? '').toLowerCase()
    const rows = items.filter((x) => x.type === type && (!st2 || x.status === st2) && (!par || (par === 'none' ? x.parentId === null : x.parentId === par)) && (!q || x.name.toLowerCase().includes(q))).map(view)
    return ctx.page(rows, p, (r, k) => { const v = (r as unknown as Record<string, unknown>)[k]; return typeof v === 'number' ? v : String(v ?? '').toLowerCase() }, 'name')
  }
  if (method === 'POST' && route === '/master-data') {
    const type = String(b.type) as T, name = String(b.name ?? '').trim(), parentId = b.parent_id ? String(b.parent_id) : null
    if (!TYPES.includes(type)) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { type: 'Unknown list' })
    const par = parentId ? items.find((q) => q.id === parentId) : null
    if (type === 'caste' && !par) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { parent_id: 'Choose the religion this belongs to' })
    if (parentId && (!par || par.type !== (type === 'caste' ? 'religion' : 'location') || type === 'religion' || type === 'education' || type === 'occupation')) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { parent_id: 'This list has no parent' })
    if (par && par.status !== 'active') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { parent_id: 'The parent is disabled. Enable it first' })
    if (par && par.type === 'location' && par.parentId) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { parent_id: 'Choose a state, not a city' })
    const err = nameError(type, parentId, name); if (err) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { name: err })
    const id = add(type, name, 0, parentId); ctx.log('masterdata.add', `masterdata:${id}`, `${type}: ${name}${par ? ` under ${par.name}` : ''}`)
    return view(find(id))
  }
  if (method === 'PATCH' && (m = route.match(/^\/master-data\/([^/]+)$/))) {
    const x = find(m[1]!), action = b.action ? String(b.action) : 'edit'
    checkVersion(x)
    if (action === 'edit') {
      const name = String(b.name ?? '').trim(), err = nameError(x.type, x.parentId, name, x.id); if (err) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { name: err })
      const was = x.name; x.name = name; touch(x); ctx.log('masterdata.edit', `masterdata:${x.id}`, `${x.type}: ${was} to ${name}${x.inUse ? `, shown to ${x.inUse} members` : ''}`)
    } else if (action === 'disable') {
      if (x.status === 'disabled') throw fail(409, 'ALREADY_HANDLED', 'Already disabled')
      if (children(x).some((c) => c.status === 'active')) throw fail(409, 'HAS_ACTIVE_CHILDREN', 'Disable the values under it first')
      ctx.needReason(b); x.status = 'disabled'; touch(x); ctx.log('masterdata.disable', `masterdata:${x.id}`, `${x.type}: ${x.name}. ${b.reason}`)
    } else if (action === 'enable') {
      if (x.status === 'active') throw fail(409, 'ALREADY_HANDLED', 'Already active')
      const par = x.parentId ? find(x.parentId) : null
      if (par && par.status !== 'active') throw fail(409, 'PARENT_DISABLED', `Enable ${par.name} first`)
      x.status = 'active'; touch(x); ctx.log('masterdata.enable', `masterdata:${x.id}`, `${x.type}: ${x.name}. ${b.reason ?? ''}`)
    } else throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { action: 'Unknown action' })
    return view(x)
  }
  if (method === 'POST' && (m = route.match(/^\/master-data\/([^/]+)\/merge$/))) {
    const x = find(m[1]!), into = items.find((q) => q.id === String(b.into_id))
    checkVersion(x)
    if (!into || into.id === x.id || into.type !== x.type || into.parentId !== x.parentId) throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { into_id: 'Choose a different value from the same list and the same parent' })
    if (into.status !== 'active') throw fail(422, 'VALIDATION_ERROR', 'Invalid input', { into_id: 'Merge into an active value' })
    if (children(x).length) throw fail(409, 'HAS_CHILDREN', 'Merge or move the values under it first')
    ctx.needReason(b)
    const moved = x.inUse; into.inUse += moved; touch(into); items.splice(items.indexOf(x), 1) // members using the old value now use the other one
    ctx.log('masterdata.merge', `masterdata:${into.id}`, `${x.type}: ${x.name} into ${into.name}, ${moved} members moved. ${b.reason}`)
    return { ...view(into), moved }
  }
  if (method === 'DELETE' && (m = route.match(/^\/master-data\/([^/]+)$/))) {
    const x = find(m[1]!)
    checkVersion(x)
    if (x.inUse > 0) throw fail(409, 'IN_USE', `${x.inUse} member${x.inUse === 1 ? ' uses' : 's use'} this value, so it cannot be deleted. Disable it or merge it into another value instead.`) // values in use are never deleted
    if (children(x).length) throw fail(409, 'HAS_CHILDREN', 'Delete or move the values under it first')
    ctx.needReason(b); items.splice(items.indexOf(x), 1); ctx.log('masterdata.delete', `masterdata:${x.id}`, `${x.type}: ${x.name}. ${b.reason}`)
    return {}
  }
  return NOT_HANDLED
}
