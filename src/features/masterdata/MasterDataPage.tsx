import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, GitMerge, Pencil, Plus, Power, Trash2, Undo2 } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { formatDateIST } from '@/lib/format'
import { useDebounced, useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls, primaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { AddDialog, EditDialog, MergeDialog, StatusDialog } from './MasterDialogs'
import { LISTS, type ListKey, type MasterItem, type Summary } from './types'

type Dialog = { kind: 'add' } | { kind: 'edit' | 'merge' | 'disable' | 'enable' | 'delete'; item: MasterItem }

export function MasterDataPage() {
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const type = (LISTS.some((l) => l.key === params.get('type')) ? params.get('type') : 'religion') as ListKey
  const meta = LISTS.find((l) => l.key === type)!
  const lp = useListParams('name', ['status', 'parent']) // these are values like "Hindu", not personal data, so search can stay in the URL
  const [search, setSearch] = useState(lp.q)
  const q = useDebounced(search)
  const prev = useRef(q)
  useEffect(() => { if (prev.current === q) return; prev.current = q; lp.update({ q }) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps -- keep the search in the URL, back to page 1
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const summary = useQuery({ queryKey: ['master-summary'], queryFn: () => api<Summary>('GET', '/master-data/summary') })
  const query = useQuery({
    queryKey: ['master', type, lp.page, lp.sort, lp.q, lp.filters],
    queryFn: () => api<Page<MasterItem>>('GET', `/master-data${qs({ type, page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, q: lp.q, status: lp.filters.status, parent: lp.filters.parent })}`),
  })
  const parents = useQuery({
    queryKey: ['master-parents-filter', type], enabled: !!meta.parent,
    queryFn: () => api<Page<MasterItem>>('GET', `/master-data${qs(meta.parent === 'religion' ? { type: 'religion', page_size: 100 } : { type: 'location', parent: 'none', page_size: 100 })}`),
  })
  const refresh = async () => { await Promise.all(['master', 'master-summary', 'master-parents', 'master-parents-filter', 'master-merge', 'audit'].map((k) => qc.invalidateQueries({ queryKey: [k] }))) }
  const done = async (msg: string) => { setDialog(null); setNotice(msg); await refresh() }
  const switchType = (t: ListKey) => { setParams({ type: t }, { replace: true }); setNotice(null); setSearch('') }
  const small = 'inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px] hover:bg-background disabled:opacity-50'

  const columns: ColumnDef<MasterItem, unknown>[] = [
    { id: 'name', header: meta.label, cell: ({ row: { original: r } }) => <div className="leading-tight"><p className="font-medium">{r.name}</p>{r.parent && <p className="text-[12px] text-muted">{r.parent.name}</p>}{!r.parent && type === 'location' && <p className="text-[12px] text-muted">State</p>}</div> },
    { id: 'in_use', header: 'Members using it', cell: ({ row: { original: r } }) => r.in_use.toLocaleString('en-IN') },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => r.status === 'active' ? <StatusBadge tone="success">Active</StatusBadge> : <StatusBadge tone="neutral">Disabled</StatusBadge> },
    { id: 'updated_at', header: 'Updated', cell: ({ row: { original: r } }) => formatDateIST(r.updated_at) },
    { id: 'actions', header: 'Actions', cell: ({ row: { original: r } }) => (
      <div className="flex flex-wrap items-center gap-1">
        <button className={small} onClick={() => setDialog({ kind: 'edit', item: r })}><Pencil size={14} aria-hidden /> Rename</button>
        <button className={small} onClick={() => setDialog({ kind: 'merge', item: r })}><GitMerge size={14} aria-hidden /> Merge</button>
        {r.status === 'active' ? <button className={small} onClick={() => setDialog({ kind: 'disable', item: r })}><Power size={14} aria-hidden /> Disable</button> : <button className={small} onClick={() => setDialog({ kind: 'enable', item: r })}><Undo2 size={14} aria-hidden /> Enable</button>}
        {r.in_use > 0
          ? <span className="text-[12px] text-muted">In use, cannot delete</span>
          : <button className={`${small} text-destructive`} onClick={() => setDialog({ kind: 'delete', item: r })}><Trash2 size={14} aria-hidden /> Delete</button>}
      </div>
    ) },
  ]
  const d = dialog
  return (
    <section>
      <PageHeader title="Master data" description="The lists members choose from when they fill in a profile. A value that members use can never be deleted: rename it, disable it, or merge it into the right one."
        actions={<button onClick={() => setDialog({ kind: 'add' })} className={`${primaryBtn} inline-flex items-center gap-2`}><Plus size={16} aria-hidden /> Add {meta.one}</button>} />
      <div role="tablist" aria-label="Lists" className="mb-4 flex flex-wrap gap-1 border-b border-border">
        {LISTS.map((l) => <button key={l.key} role="tab" aria-selected={type === l.key} onClick={() => switchType(l.key)} className={`h-10 px-4 ${type === l.key ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted hover:text-foreground'}`}>{l.label}{summary.data ? ` (${summary.data[l.key].values})` : ''}</button>)}
      </div>
      {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-64"><Field id="md-q" label="Search"><input id="md-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Find a ${meta.label.toLowerCase()}`} className={inputCls} /></Field></div>
        <div className="w-44"><Field id="md-status" label="Status"><select id="md-status" value={lp.filters.status} onChange={(e) => lp.update({ status: e.target.value })} className={inputCls}><option value="">All</option><option value="active">Active</option><option value="disabled">Disabled</option></select></Field></div>
        {meta.parent && <div className="w-52"><Field id="md-par" label={meta.parent === 'religion' ? 'Religion' : 'State'}><select id="md-par" value={lp.filters.parent} onChange={(e) => lp.update({ parent: e.target.value })} className={inputCls}><option value="">All</option>{type === 'location' && <option value="none">States only</option>}{parents.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field></div>}
      </div>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['name', 'in_use', 'updated_at']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="Nothing matches these filters." />

      {d?.kind === 'add' && <AddDialog type={type} onClose={() => setDialog(null)} onDone={done} />}
      {d?.kind === 'edit' && <EditDialog item={d.item} onClose={() => setDialog(null)} onDone={done} onConflict={refresh} />}
      {d?.kind === 'merge' && <MergeDialog item={d.item} onClose={() => setDialog(null)} onDone={done} onConflict={refresh} />}
      {(d?.kind === 'disable' || d?.kind === 'enable' || d?.kind === 'delete') && <StatusDialog item={d.item} mode={d.kind} onClose={() => setDialog(null)} onDone={done} onConflict={refresh} />}
    </section>
  )
}
