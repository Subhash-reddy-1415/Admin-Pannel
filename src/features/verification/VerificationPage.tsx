import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Lock, PlayCircle } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateTimeIST, formatWaiting } from '@/lib/format'
import { useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls, primaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import type { VerificationItem } from './types'

/** Oldest first. The queue refreshes every 30 seconds so counts and claim locks stay current. */
export function VerificationPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const notice = (useLocation().state as { notice?: string } | null)?.notice
  const lp = useListParams('submitted_at', ['view'], { searchInUrl: false })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const query = useQuery({
    queryKey: ['verifications', lp.page, lp.sort, lp.filters],
    queryFn: () => api<Page<VerificationItem>>('GET', `/verifications${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, view: lp.filters.view })}`),
    refetchInterval: 30_000,
  })

  async function start(path: string, key: string) {
    setBusy(key); setError(null)
    try {
      const item = await api<VerificationItem>('POST', path)
      await qc.invalidateQueries({ queryKey: ['verifications'] })
      navigate(`/verification/${item.id}`)
    } catch (e) {
      setError(errorMessage(e))
      await qc.invalidateQueries({ queryKey: ['verifications'] }) // someone else may have taken it: show the fresh queue
    } finally { setBusy(null) }
  }

  const columns: ColumnDef<VerificationItem, unknown>[] = [
    { id: 'submitted_at', header: 'Waiting', cell: ({ row: { original: r } }) => <div className="leading-tight"><p className="font-medium">{formatWaiting(r.submitted_at)}</p><p className="text-[12px] text-muted">{formatDateTimeIST(r.submitted_at)}</p></div> },
    { id: 'member', header: 'Member', cell: ({ row: { original: r } }) => <div className="leading-tight"><p className="font-medium">{r.user.name}</p><p className="text-[12px] text-muted">{r.user.id}, {r.user.age}, {r.user.city}</p></div> },
    { id: 'document', header: 'Document', cell: ({ row: { original: r } }) => r.document_kind },
    { id: 'claim', header: 'Status', cell: ({ row: { original: r } }) => r.mine ? <StatusBadge tone="info">Claimed by you</StatusBadge> : r.claimed_by ? <span className="inline-flex items-center gap-1 text-warning"><Lock size={14} aria-hidden /> In review by {r.claimed_by.name}</span> : <StatusBadge tone="neutral">Unclaimed</StatusBadge> },
    { id: 'actions', header: 'Action', cell: ({ row: { original: r } }) => r.claimed_by && !r.mine
      ? <span className="text-[12px] text-muted">Locked</span>
      : <button disabled={busy !== null} onClick={() => void start(`/verifications/${r.id}/claim`, r.id)} className="h-8 rounded-control border border-border px-3 hover:bg-background disabled:opacity-60">{busy === r.id ? 'Opening…' : r.mine ? 'Continue' : 'Review'}</button> },
  ]

  return (
    <section>
      <PageHeader title="Verification queue" description="Check each ID document against the profile, then approve, reject or ask for a new upload. Claiming a request locks it so nobody else reviews the same one."
        actions={<button onClick={() => void start('/verifications/claim-next', 'next')} disabled={busy !== null} className={`${primaryBtn} inline-flex items-center gap-2`}><PlayCircle size={16} aria-hidden /> {busy === 'next' ? 'Opening…' : 'Review next'}</button>} />
      {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}
      {error && <p role="alert" className="mb-4 rounded-control border border-destructive p-3 text-destructive">{error}</p>}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="w-52"><Field id="v-view" label="Show"><select id="v-view" value={lp.filters.view} onChange={(e) => lp.update({ view: e.target.value })} className={inputCls}><option value="">All waiting</option><option value="unclaimed">Unclaimed</option><option value="mine">Claimed by me</option></select></Field></div>
        <p role="status" className="text-muted"><strong className="text-foreground">{query.data?.total ?? 0}</strong> waiting. Refreshes every 30 seconds. <Link to="/users" className="text-primary underline">All users</Link></p>
      </div>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['submitted_at']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="Nothing is waiting for review." />
    </section>
  )
}
