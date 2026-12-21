import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { formatDateTimeIST } from '@/lib/format'
import { useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls, primaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { AnnouncementForm } from './AnnouncementForm'
import { AnnouncementStatus } from './badges'
import { audienceText, type AnnouncementItem } from './types'

export function AnnouncementsPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const lp = useListParams('-created_at', ['status'], { searchInUrl: false })
  const [creating, setCreating] = useState(false)
  const query = useQuery({
    queryKey: ['announcements', lp.page, lp.sort, lp.filters.status],
    queryFn: () => api<Page<AnnouncementItem>>('GET', `/announcements${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, status: lp.filters.status })}`),
    refetchInterval: 30_000,
  })

  const columns: ColumnDef<AnnouncementItem, unknown>[] = [
    { id: 'title', header: 'Announcement', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/announcements/${r.id}`} className="font-medium text-primary underline">{r.title}</Link><p className="text-[12px] text-muted">{r.channels.map((c) => (c === 'push' ? 'Push' : 'Email')).join(' and ')}, by {r.created_by}</p></div> },
    { id: 'audience', header: 'Audience', cell: ({ row: { original: r } }) => audienceText(r.audience) },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => <AnnouncementStatus status={r.status} /> },
    { id: 'scheduled_at', header: 'When', cell: ({ row: { original: r } }) => r.sent_at ? <span>Sent {formatDateTimeIST(r.sent_at)}</span> : r.scheduled_at ? <span>Goes out {formatDateTimeIST(r.scheduled_at)}</span> : <span className="text-muted">Not scheduled</span> },
    { id: 'delivery', header: 'Delivery', cell: ({ row: { original: r } }) => { const s = r.stats; if (!s) return <span className="text-muted">Not sent</span>; const delivered = s.push.delivered + s.email.delivered, failed = s.push.failed + s.email.failed, skipped = s.push.skipped + s.email.skipped; return <span>{delivered} delivered, {failed} failed, {skipped} skipped by preference</span> } },
    { id: 'created_at', header: 'Created', cell: ({ row: { original: r } }) => formatDateTimeIST(r.created_at) },
  ]

  return (
    <section>
      <PageHeader title="Announcements" description="Push and email messages to groups of members. Nothing is sent straight away: schedule it at least 10 minutes ahead so there is time to cancel. Members who turned a channel off never receive it."
        actions={<button onClick={() => setCreating(true)} className={`${primaryBtn} inline-flex items-center gap-2`}><Plus size={16} aria-hidden /> New announcement</button>} />
      <div className="mb-4 w-52"><Field id="an-status" label="Show"><select id="an-status" value={lp.filters.status} onChange={(e) => lp.update({ status: e.target.value })} className={inputCls}><option value="">All</option><option value="draft">Drafts</option><option value="scheduled">Scheduled</option><option value="sent">Sent</option><option value="cancelled">Cancelled</option></select></Field></div>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['created_at', 'scheduled_at']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No announcements yet." />
      {creating && <AnnouncementForm onClose={() => setCreating(false)} onConflict={async () => { await qc.invalidateQueries({ queryKey: ['announcements'] }) }}
        onSaved={async (_msg, id) => { setCreating(false); await qc.invalidateQueries({ queryKey: ['announcements'] }); await qc.invalidateQueries({ queryKey: ['audit'] }); navigate(`/announcements/${id}`) }} />}
    </section>
  )
}
