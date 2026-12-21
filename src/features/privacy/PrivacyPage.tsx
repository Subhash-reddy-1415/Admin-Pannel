import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery } from '@tanstack/react-query'
import { api, qs, type Page } from '@/lib/api-client'
import { formatWaiting } from '@/lib/format'
import { useDebounced, useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { SlaTimer } from '@/components/SlaTimer'
import { StatusBadge } from '@/components/StatusBadge'
import { TYPES, type PrivacyItem } from './types'

export const PrivacyStatus = ({ status }: { status: PrivacyItem['status'] }) =>
  status === 'received' ? <StatusBadge tone="warning">Identity not checked</StatusBadge> : status === 'identity_verified' ? <StatusBadge tone="info">Ready to fulfil</StatusBadge> : status === 'fulfilled' ? <StatusBadge tone="success">Fulfilled</StatusBadge> : <StatusBadge tone="neutral">Rejected</StatusBadge>

/** Deletions first by their 30 day deadline, then everything else oldest first. Refreshes every 30 seconds. */
export function PrivacyPage() {
  const lp = useListParams('due_at', ['view', 'type'], { searchInUrl: false })
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const prev = useRef(q)
  useEffect(() => { if (prev.current === q) return; prev.current = q; lp.update({}) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps -- back to page 1 when the search changes

  const query = useQuery({
    queryKey: ['privacy', lp.page, lp.sort, q, lp.filters],
    queryFn: () => api<Page<PrivacyItem>>('GET', `/privacyrequests${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, q, view: lp.filters.view, type: lp.filters.type })}`),
    refetchInterval: 30_000,
  })

  const columns: ColumnDef<PrivacyItem, unknown>[] = [
    { id: 'due_at', header: 'Deadline', cell: ({ row: { original: r } }) => r.due_at
      ? <SlaTimer createdAt={r.received_at} dueAt={r.due_at} resolvedAt={r.resolved_at} prefix="Delete" />
      : <span className="text-muted">No fixed deadline</span> },
    { id: 'request', header: 'Request', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/privacy/${r.id}`} className="font-medium text-primary underline">{r.type_label}</Link><p className="text-[12px] text-muted">{r.id}, {r.channel}</p></div> },
    { id: 'member', header: 'Member', cell: ({ row: { original: r } }) => <div className="leading-tight"><p>{r.member.name}</p><p className="text-[12px] text-muted">{r.member.id}</p></div> },
    { id: 'received_at', header: 'Age', cell: ({ row: { original: r } }) => formatWaiting(r.received_at) },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => <PrivacyStatus status={r.status} /> },
  ]
  const sel = (id: string, label: string, key: string, options: [string, string][], all: string) => (
    <div className="w-52"><Field id={id} label={label}><select id={id} value={lp.filters[key]} onChange={(e) => lp.update({ [key]: e.target.value })} className={inputCls}><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field></div>
  )

  return (
    <section>
      <PageHeader title="Privacy requests" description="Members asking to see, correct, export or delete their data, or to withdraw consent. Check who is asking before fulfilling anything. Deletions must be done within 30 days. Payment records are kept for 7 years." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-64"><Field id="pr-q" label="Search"><input id="pr-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Request ID or member name" className={inputCls} /></Field></div>
        {sel('pr-view', 'Show', 'view', [['needs_identity', 'Identity not checked'], ['ready', 'Ready to fulfil'], ['overdue', 'Past 30-day deadline'], ['closed', 'Closed']], 'All open')}
        {sel('pr-type', 'Type', 'type', TYPES, 'All types')}
      </div>
      <p role="status" className="mb-3 text-muted"><strong className="text-foreground">{query.data?.total ?? 0}</strong> requests. Refreshes every 30 seconds.</p>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['due_at', 'received_at']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No requests match these filters." />
    </section>
  )
}
