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
import { ReportStatus, SeverityBadge } from './badges'
import type { ReportItem } from './types'

const CATEGORIES = ['Nudity', 'Impersonation', 'Morphed image', 'Government or court order', 'Harassment', 'Inappropriate photo', 'Fake profile', 'Spam', 'Asking for money']

/** Nearest deadline first. Refreshes every 30 seconds. */
export function ReportsPage() {
  const lp = useListParams('due_at', ['view', 'category', 'severity'], { searchInUrl: false })
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const prev = useRef(q)
  useEffect(() => { if (prev.current === q) return; prev.current = q; lp.update({}) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps -- back to page 1 when the search changes

  const query = useQuery({
    queryKey: ['reports', lp.page, lp.sort, q, lp.filters],
    queryFn: () => api<Page<ReportItem>>('GET', `/reports${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, q, view: lp.filters.view, category: lp.filters.category, severity: lp.filters.severity })}`),
    refetchInterval: 30_000,
  })

  const columns: ColumnDef<ReportItem, unknown>[] = [
    { id: 'due_at', header: 'Time left', cell: ({ row: { original: r } }) => <SlaTimer createdAt={r.created_at} dueAt={r.due_at} resolvedAt={r.resolved_at} /> },
    { id: 'category', header: 'Report', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/reports/${r.id}`} className="font-medium text-primary underline">{r.category}</Link><p className="text-[12px] text-muted">{r.id}</p></div> },
    { id: 'severity', header: 'Severity', cell: ({ row: { original: r } }) => <SeverityBadge severity={r.severity} /> },
    { id: 'reported', header: 'Reported user', cell: ({ row: { original: r } }) => <div className="leading-tight"><p>{r.reported.name}</p><p className="text-[12px] text-muted">{r.reported.id}</p></div> },
    { id: 'reporter', header: 'Reporter', cell: ({ row: { original: r } }) => r.reporter.name },
    { id: 'created_at', header: 'Age', cell: ({ row: { original: r } }) => formatWaiting(r.created_at) },
    { id: 'assignee', header: 'Assigned to', cell: ({ row: { original: r } }) => r.mine ? 'You' : r.assignee?.name ?? <span className="text-muted">Unassigned</span> },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => <ReportStatus r={r} /> },
  ]
  const sel = (id: string, label: string, key: string, options: [string, string][], all = 'All') => (
    <div className="w-48"><Field id={id} label={label}><select id={id} value={lp.filters[key]} onChange={(e) => lp.update({ [key]: e.target.value })} className={inputCls}><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field></div>
  )

  return (
    <section>
      <PageHeader title="Reports" description="Member reports, nearest deadline first. Each report shows only the reported messages and a little context around them." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-64"><Field id="rep-q" label="Search"><input id="rep-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Report ID or member name" className={inputCls} /></Field></div>
        {sel('rep-view', 'Show', 'view', [['unassigned', 'Unassigned'], ['mine', 'Assigned to me'], ['escalated', 'Escalated'], ['resolved', 'Resolved']], 'All open')}
        {sel('rep-cat', 'Category', 'category', CATEGORIES.map((c) => [c, c]))}
        {sel('rep-sev', 'Severity', 'severity', [['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low']])}
      </div>
      <p role="status" className="mb-3 text-muted"><strong className="text-foreground">{query.data?.total ?? 0}</strong> reports. Refreshes every 30 seconds.</p>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['due_at', 'created_at']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No reports match these filters." />
    </section>
  )
}
