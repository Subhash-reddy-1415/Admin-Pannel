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
import type { GrievanceItem } from './types'

const CATEGORIES: [string, string][] = [['nudity_impersonation', 'Nudity, impersonation or morphed image'], ['legal_order', 'Court or government order'], ['content_removal', 'Content removal request'], ['general', 'General grievance']]

export const GrievanceStatus = ({ status }: { status: GrievanceItem['status'] }) =>
  status === 'received' ? <StatusBadge tone="warning">Not acknowledged</StatusBadge> : status === 'acknowledged' ? <StatusBadge tone="info">Acknowledged</StatusBadge> : <StatusBadge tone="success">Resolved</StatusBadge>

/** Nearest legal deadline first. Refreshes every 30 seconds. */
export function GrievancesPage() {
  const lp = useListParams('next_due_at', ['view', 'category'], { searchInUrl: false })
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const prev = useRef(q)
  useEffect(() => { if (prev.current === q) return; prev.current = q; lp.update({}) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps -- back to page 1 when the search changes
  const resolvedView = lp.filters.view === 'resolved'

  const query = useQuery({
    queryKey: ['grievances', lp.page, lp.sort, q, lp.filters],
    queryFn: () => api<Page<GrievanceItem>>('GET', `/grievances${qs({ page: lp.page, page_size: PAGE_SIZE, sort: resolvedView && lp.sort === 'next_due_at' ? '-resolved_at' : lp.sort, q, view: lp.filters.view, category: lp.filters.category })}`),
    refetchInterval: 30_000,
  })

  const columns: ColumnDef<GrievanceItem, unknown>[] = [
    { id: 'next_due_at', header: 'Next deadline', cell: ({ row: { original: r } }) => r.resolved_at
      ? <SlaTimer createdAt={r.received_at} dueAt={r.resolve_due_at} resolvedAt={r.resolved_at} prefix="Resolved" />
      : <SlaTimer createdAt={r.received_at} dueAt={r.next_due_at!} prefix={r.next_due_kind === 'acknowledge' ? 'Acknowledge' : 'Resolve'} /> },
    { id: 'ticket', header: 'Ticket', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/grievances/${r.id}`} className="font-medium text-primary underline">{r.subject}</Link><p className="text-[12px] text-muted">{r.id}, {r.category_label}</p></div> },
    { id: 'received_at', header: 'Age', cell: ({ row: { original: r } }) => formatWaiting(r.received_at) },
    { id: 'complainant', header: 'Complainant', cell: ({ row: { original: r } }) => <div className="leading-tight"><p>{r.complainant.name}</p><p className="text-[12px] text-muted">{r.complainant.contact_masked}</p></div> },
    { id: 'assignee', header: 'Assigned to', cell: ({ row: { original: r } }) => r.mine ? 'You' : r.assignee?.name ?? <span className="text-muted">Unassigned</span> },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => <GrievanceStatus status={r.status} /> },
  ]
  const sel = (id: string, label: string, key: string, options: [string, string][], all: string) => (
    <div className="w-56"><Field id={id} label={label}><select id={id} value={lp.filters[key]} onChange={(e) => lp.update({ [key]: e.target.value })} className={inputCls}><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field></div>
  )

  return (
    <section>
      <PageHeader title="Grievances" description="Formal complaints with legal deadlines. Every grievance must be acknowledged within 24 hours, and then resolved within the time for its type. The list is ordered by the nearest deadline." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-64"><Field id="gr-q" label="Search"><input id="gr-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ticket ID, name or subject" className={inputCls} /></Field></div>
        {sel('gr-view', 'Show', 'view', [['overdue', 'Overdue'], ['unacknowledged', 'Not acknowledged'], ['unassigned', 'Unassigned'], ['mine', 'Assigned to me'], ['resolved', 'Resolved']], 'All open')}
        {sel('gr-cat', 'Type', 'category', CATEGORIES, 'All types')}
      </div>
      <p role="status" className="mb-3 text-muted"><strong className="text-foreground">{query.data?.total ?? 0}</strong> tickets. Refreshes every 30 seconds.</p>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['next_due_at', 'received_at']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No grievances match these filters." />
    </section>
  )
}
