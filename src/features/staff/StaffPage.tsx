import { useEffect, useRef, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Plus, ShieldOff, UserCheck, UserCog, UserX } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { formatDateTimeIST } from '@/lib/format'
import { ROLE_LABEL, type Role } from '@/lib/permissions'
import { useDebounced, useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls, primaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { useAuth } from '@/features/auth/AuthProvider'
import { InviteDialog } from './InviteDialog'

interface StaffRow { id: string; name: string; email: string; role: Role; tenant: { id: string; name: string } | null; status: 'active' | 'invited' | 'disabled'; last_login: string | null; two_fa: boolean; version: number }
type Action = { kind: 'role' | 'reset2fa' | 'disable' | 'enable'; row: StaffRow }

export function StaffPage() {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const lp = useListParams('name', ['role', 'status'])
  const [search, setSearch] = useState(lp.q)
  const debounced = useDebounced(search)
  const prev = useRef(debounced)
  useEffect(() => { if (prev.current === debounced) return; prev.current = debounced; lp.update({ q: debounced }) }, [debounced]) // eslint-disable-line react-hooks/exhaustive-deps -- keep the search in the URL, back to page 1

  const [inviting, setInviting] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const [newRole, setNewRole] = useState<Role>('moderator')
  const [newTenant, setNewTenant] = useState('')

  const query = useQuery({
    queryKey: ['staff', lp.page, lp.sort, lp.q, lp.filters],
    queryFn: () => api<Page<StaffRow>>('GET', `/staff${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, q: lp.q, role: lp.filters.role, status: lp.filters.status })}`),
  })
  const tenants = useQuery({ queryKey: ['tenants'], queryFn: () => api<Page<{ id: string; name: string }>>('GET', '/tenants?status=active&page_size=100'), enabled: action?.kind === 'role' })

  function open(kind: Action['kind'], row: StaffRow) { setAction({ kind, row }); setNewRole(row.role); setNewTenant(row.tenant?.id ?? '') }
  async function done() { setAction(null); await Promise.all([qc.invalidateQueries({ queryKey: ['staff'] }), qc.invalidateQueries({ queryKey: ['audit'] })]) }

  const columns: ColumnDef<StaffRow, unknown>[] = [
    { id: 'name', header: 'Name', cell: ({ row: { original: r } }) => <div className="leading-tight"><p className="font-medium">{r.name}{r.id === profile?.id && <span className="ml-2 text-[12px] text-muted">(you)</span>}</p><p className="text-[12px] text-muted">{r.email}</p></div> },
    { id: 'role', header: 'Role', cell: ({ row: { original: r } }) => ROLE_LABEL[r.role] },
    { id: 'tenant', header: 'Tenant', cell: ({ row: { original: r } }) => r.tenant?.name ?? <span className="text-muted">All</span> },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => r.status === 'active' ? <StatusBadge tone="success">Active</StatusBadge> : r.status === 'invited' ? <StatusBadge tone="warning">Invited</StatusBadge> : <StatusBadge tone="destructive">Disabled</StatusBadge> },
    { id: 'two_fa', header: '2FA', cell: ({ row: { original: r } }) => r.two_fa ? <StatusBadge tone="success">On</StatusBadge> : <StatusBadge tone="warning">Not set up</StatusBadge> },
    { id: 'last_login', header: 'Last login', cell: ({ row: { original: r } }) => r.last_login ? formatDateTimeIST(r.last_login) : <span className="text-muted">Never</span> },
    {
      id: 'actions', header: 'Actions', cell: ({ row: { original: r } }) => {
        if (r.id === profile?.id) return <span className="text-[12px] text-muted">Use My account</span>
        const btn = 'inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px] hover:bg-background'
        return (
          <div className="flex flex-wrap gap-1">
            {r.status !== 'invited' && <button className={btn} onClick={() => open('role', r)}><UserCog size={14} aria-hidden /> Change role</button>}
            {r.status === 'active' && r.two_fa && <button className={btn} onClick={() => open('reset2fa', r)}><KeyRound size={14} aria-hidden /> Reset 2FA</button>}
            {r.status === 'disabled' ? <button className={btn} onClick={() => open('enable', r)}><UserCheck size={14} aria-hidden /> Enable</button> : <button className={`${btn} text-destructive`} onClick={() => open('disable', r)}><UserX size={14} aria-hidden /> Disable</button>}
          </div>
        )
      },
    },
  ]

  const a = action
  return (
    <section>
      <PageHeader title="Staff and roles" description="Invite staff, change roles, disable accounts and reset authenticators. Keep at least two SuperAdmins so a lost authenticator can always be reset."
        actions={<button onClick={() => setInviting(true)} className={`${primaryBtn} inline-flex items-center gap-2`}><Plus size={16} aria-hidden /> Invite staff</button>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-64"><Field id="staff-q" label="Search"><input id="staff-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or email" className={inputCls} /></Field></div>
        <div className="w-48"><Field id="staff-role" label="Role"><select id="staff-role" value={lp.filters.role} onChange={(e) => lp.update({ role: e.target.value })} className={inputCls}><option value="">All roles</option>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field></div>
        <div className="w-40"><Field id="staff-status" label="Status"><select id="staff-status" value={lp.filters.status} onChange={(e) => lp.update({ status: e.target.value })} className={inputCls}><option value="">All</option><option value="active">Active</option><option value="invited">Invited</option><option value="disabled">Disabled</option></select></Field></div>
      </div>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['name', 'role', 'status', 'last_login']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No staff match these filters." />

      {inviting && <InviteDialog onClose={() => setInviting(false)} />}

      {a?.kind === 'role' && (
        <ConfirmDialog title={`Change role for ${a.row.name}`} description="Role changes take effect on their next request." confirmLabel="Change role" requireTotp onClose={() => setAction(null)}
          onConfirm={async (v) => { await api('PATCH', `/staff/${a.row.id}`, { role: newRole, tenant_id: newRole === 'tenant_moderator' ? newTenant : null, ...v }, { ifMatch: String(a.row.version) }); await done() }}>
          <Field id="role-new" label="New role"><select id="role-new" value={newRole} onChange={(e) => setNewRole(e.target.value as Role)} className={inputCls}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
          {newRole === 'tenant_moderator' && <Field id="role-tenant" label="Tenant"><select id="role-tenant" value={newTenant} onChange={(e) => setNewTenant(e.target.value)} className={inputCls}><option value="">Choose a tenant</option>{tenants.data?.items.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
        </ConfirmDialog>
      )}
      {a?.kind === 'reset2fa' && (
        <ConfirmDialog title={`Reset 2FA for ${a.row.name}`} description="Their authenticator is removed. They must enrol a new one at their next sign-in. Only do this after confirming their identity." confirmLabel="Reset 2FA" destructive requireTotp onClose={() => setAction(null)}
          onConfirm={async (v) => { await api('POST', `/staff/${a.row.id}/reset-2fa`, v, { ifMatch: String(a.row.version) }); await done() }} />
      )}
      {a?.kind === 'disable' && (
        <ConfirmDialog title={`Disable ${a.row.name}`} description="All their sessions end at once and they cannot sign in until you enable the account again." confirmLabel="Disable account" destructive onClose={() => setAction(null)}
          onConfirm={async (v) => { await api('POST', `/staff/${a.row.id}/disable`, v, { ifMatch: String(a.row.version) }); await done() }}>
          <p className="flex items-center gap-2 text-warning"><ShieldOff size={16} aria-hidden /> The last active SuperAdmin cannot be disabled.</p>
        </ConfirmDialog>
      )}
      {a?.kind === 'enable' && (
        <ConfirmDialog title={`Enable ${a.row.name}`} description="They can sign in again with their existing password and authenticator." confirmLabel="Enable account" onClose={() => setAction(null)}
          onConfirm={async (v) => { await api('POST', `/staff/${a.row.id}/enable`, v, { ifMatch: String(a.row.version) }); await done() }} />
      )}
    </section>
  )
}
