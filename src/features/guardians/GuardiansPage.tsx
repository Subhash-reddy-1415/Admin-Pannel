import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { formatWaiting } from '@/lib/format'
import { useDebounced, useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { ConsentBadge, LinkBadge, ParentVerificationBadge } from './badges'
import type { GuardianItem } from './types'

/** Oldest request first. A parent is linked only with the adult member's consent. */
export function GuardiansPage() {
  const lp = useListParams('requested_at', ['view', 'status', 'consent'], { searchInUrl: false })
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const prev = useRef(q)
  useEffect(() => { if (prev.current === q) return; prev.current = q; lp.update({}) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps -- back to page 1 when the search changes

  const query = useQuery({
    queryKey: ['guardians', lp.page, lp.sort, q, lp.filters],
    queryFn: () => api<Page<GuardianItem>>('GET', `/guardian-links${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, q, ...lp.filters })}`),
    refetchInterval: 30_000,
  })
  const attention = query.data?.items.filter((r) => r.needs_attention).length ?? 0

  const columns: ColumnDef<GuardianItem, unknown>[] = [
    { id: 'requested_at', header: 'Asked', cell: ({ row: { original: r } }) => formatWaiting(r.requested_at) + ' ago' },
    { id: 'parent', header: 'Parent', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/guardians/${r.id}`} className="font-medium text-primary underline">{r.parent.name}</Link><p className="text-[12px] text-muted">{r.parent.relation}, {r.parent.phone_masked}</p><div className="mt-1"><ParentVerificationBadge value={r.parent.verification} /></div></div> },
    { id: 'child', header: 'Member', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/users/${r.child.id}`} className="text-primary underline">{r.child.name}</Link><p className="text-[12px] text-muted">{r.child.id}, {r.child.age}</p></div> },
    { id: 'consent', header: 'Member consent', cell: ({ row: { original: r } }) => <ConsentBadge status={r.consent.status} /> },
    { id: 'shared', header: 'Parent can see', cell: ({ row: { original: r } }) => r.shared_fields.length ? <span>{r.shared_fields.join(', ')}</span> : <span className="text-muted">Nothing</span> },
    { id: 'status', header: 'Link', cell: ({ row: { original: r } }) => <div className="flex flex-col gap-1"><LinkBadge status={r.status} />{r.needs_attention && <span className="inline-flex items-center gap-1 text-[12px] text-destructive"><AlertTriangle size={12} aria-hidden /> Revoke access</span>}</div> },
  ]
  const sel = (id: string, label: string, key: string, options: [string, string][], all: string) => (
    <div className="w-52"><Field id={id} label={label}><select id={id} value={lp.filters[key]} onChange={(e) => lp.update({ [key]: e.target.value })} className={inputCls}><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field></div>
  )

  return (
    <section>
      <PageHeader title="Parent links" description="Parents asking to see a member's profile. The adult member must agree first, and a parent only sees what the member agreed to share." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-64"><Field id="gl-q" label="Search"><input id="gl-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Parent, member or link ID" className={inputCls} /></Field></div>
        {sel('gl-view', 'Show', 'view', [['waiting', 'Waiting for review'], ['attention', 'Consent withdrawn, access still on']], 'Everything')}
        {sel('gl-status', 'Link', 'status', [['requested', 'Waiting for review'], ['approved', 'Approved'], ['revoked', 'Revoked'], ['rejected', 'Rejected']], 'Any')}
        {sel('gl-consent', 'Member consent', 'consent', [['given', 'Agreed'], ['pending', 'Has not answered'], ['declined', 'Declined'], ['withdrawn', 'Withdrew']], 'Any')}
      </div>
      {attention > 0 && lp.filters.view !== 'attention' && <p role="status" className="mb-3 flex items-center gap-2 rounded-control border border-destructive p-3 text-destructive"><AlertTriangle size={16} aria-hidden /> {attention} on this page: the member withdrew consent but the parent can still see their profile. Open them and revoke access.</p>}
      <p role="status" className="mb-3 text-muted"><strong className="text-foreground">{query.data?.total ?? 0}</strong> links. Refreshes every 30 seconds.</p>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['requested_at']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No parent links match these filters." />
    </section>
  )
}
