import { useEffect, useRef, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Pause, Pencil, Play, Plus, UserPlus } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { formatDateIST } from '@/lib/format'
import { useDebounced, useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls, primaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { AssignDialog, StatusDialog, TenantFormDialog } from './TenantDialogs'
import type { TenantRow } from './types'

type Dialog = { kind: 'new' } | { kind: 'edit' | 'assign' | 'suspend' | 'reactivate'; tenant: TenantRow }

/** Communities that run their own part of the app. Hidden until Phase 3 (feature flag). */
export function TenantsPage() {
  const qc = useQueryClient()
  const lp = useListParams('name', ['status'])
  const [search, setSearch] = useState(lp.q)
  const q = useDebounced(search)
  const prev = useRef(q)
  useEffect(() => { if (prev.current === q) return; prev.current = q; lp.update({ q }) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps -- keep the search in the URL, back to page 1
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['tenants', 'list', lp.page, lp.sort, lp.q, lp.filters.status],
    queryFn: () => api<Page<TenantRow>>('GET', `/tenants${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, q: lp.q, status: lp.filters.status })}`),
  })
  const refresh = async () => { await Promise.all(['tenants', 'staff', 'staff-assignable', 'users', 'audit'].map((k) => qc.invalidateQueries({ queryKey: [k] }))) }
  const done = async (msg: string) => { setDialog(null); setNotice(msg); await refresh() }
  const small = 'inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px] hover:bg-background'

  const columns: ColumnDef<TenantRow, unknown>[] = [
    { id: 'name', header: 'Tenant', cell: ({ row: { original: r } }) => (
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-control text-[12px] font-semibold text-white" style={{ background: r.branding.primary_color }}>{r.branding.display_name.slice(0, 2).toUpperCase()}</span>
        <div className="leading-tight"><p className="font-medium">{r.name}</p><p className="text-[12px] text-muted">{r.branding.display_name}, {r.branding.primary_color}</p></div>
      </div>) },
    { id: 'user_count', header: 'Members', cell: ({ row: { original: r } }) => r.user_count.toLocaleString('en-IN') },
    { id: 'moderators', header: 'Tenant Moderators', cell: ({ row: { original: r } }) => r.moderators.length === 0 ? <span className="text-warning">None yet</span> : <ul className="py-1 leading-tight">{r.moderators.map((m) => <li key={m.id}>{m.name}{m.status !== 'active' && <span className="text-[12px] text-muted"> ({m.status})</span>}</li>)}</ul> },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => <div className="flex flex-col gap-1">{r.status === 'active' ? <StatusBadge tone="success">Active</StatusBadge> : <StatusBadge tone="warning">Suspended</StatusBadge>}{r.suspended_reason && <span className="max-w-[14rem] text-[12px] text-muted">{r.suspended_reason}</span>}</div> },
    { id: 'created_at', header: 'Created', cell: ({ row: { original: r } }) => formatDateIST(r.created_at) },
    { id: 'actions', header: 'Actions', cell: ({ row: { original: r } }) => (
      <div className="flex flex-wrap gap-1">
        <button className={small} onClick={() => setDialog({ kind: 'edit', tenant: r })}><Pencil size={14} aria-hidden /> Edit</button>
        <button className={small} onClick={() => setDialog({ kind: 'assign', tenant: r })}><UserPlus size={14} aria-hidden /> Assign moderator</button>
        {r.status === 'active' ? <button className={`${small} text-destructive`} onClick={() => setDialog({ kind: 'suspend', tenant: r })}><Pause size={14} aria-hidden /> Suspend</button> : <button className={small} onClick={() => setDialog({ kind: 'reactivate', tenant: r })}><Play size={14} aria-hidden /> Reactivate</button>}
      </div>) },
  ]
  const d = dialog
  return (
    <section>
      <PageHeader title="Tenants" description="Communities that manage their own members through their own Tenant Moderators, who see only their tenant's records. This screen is hidden until Phase 3."
        actions={<button onClick={() => setDialog({ kind: 'new' })} className={`${primaryBtn} inline-flex items-center gap-2`}><Plus size={16} aria-hidden /> New tenant</button>} />
      {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-64"><Field id="tn-q" label="Search"><input id="tn-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tenant name" className={inputCls} /></Field></div>
        <div className="w-44"><Field id="tn-status" label="Status"><select id="tn-status" value={lp.filters.status} onChange={(e) => lp.update({ status: e.target.value })} className={inputCls}><option value="">All</option><option value="active">Active</option><option value="suspended">Suspended</option></select></Field></div>
      </div>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['name', 'user_count', 'created_at']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No tenants yet." />

      {d?.kind === 'new' && <TenantFormDialog onClose={() => setDialog(null)} onDone={done} onConflict={refresh} />}
      {d?.kind === 'edit' && <TenantFormDialog tenant={d.tenant} onClose={() => setDialog(null)} onDone={done} onConflict={refresh} />}
      {d?.kind === 'assign' && <AssignDialog tenant={d.tenant} onClose={() => setDialog(null)} onDone={done} onConflict={refresh} />}
      {(d?.kind === 'suspend' || d?.kind === 'reactivate') && <StatusDialog tenant={d.tenant} mode={d.kind} onClose={() => setDialog(null)} onDone={done} onConflict={refresh} />}
    </section>
  )
}
