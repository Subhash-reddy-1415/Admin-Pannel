import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, CalendarPlus, CheckCircle2, Gavel, Pause, Undo2 } from 'lucide-react'
import { api, newIdempotencyKey, qs, type Page } from '@/lib/api-client'
import { formatDateIST, formatDateTimeIST, formatDuration, formatWaiting } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'
import { useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { ConfirmDialog, type ConfirmValues } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { useAuth } from '@/features/auth/AuthProvider'
import type { AppealItem, SanctionItem } from './types'

type Dialog = { kind: 'lift' | 'extend'; row: SanctionItem } | { kind: 'uphold' | 'overturn'; row: AppealItem }

const TypeBadge = ({ type }: { type: 'suspension' | 'ban' }) => type === 'ban'
  ? <span className="inline-flex items-center gap-1 font-medium text-destructive"><Ban size={14} aria-hidden /> Permanent ban</span>
  : <span className="inline-flex items-center gap-1 font-medium text-warning"><Pause size={14} aria-hidden /> Suspension</span>

function Expiry({ at }: { at: string | null }) {
  if (!at) return <span className="text-muted">Never</span>
  const left = new Date(at).getTime() - Date.now()
  return <div className="leading-tight"><p>{formatDateIST(at)}</p><p className="text-[12px] text-muted">{left > 0 ? `in ${formatDuration(left)}` : 'ended'}</p></div>
}

export function EnforcementPage() {
  const { can, profile } = useAuth()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'appeals' ? 'appeals' : 'actions'
  const lp = useListParams('expires_at', ['view', 'type', 'decided'], { searchInUrl: false })
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [days, setDays] = useState('3')
  const [notice, setNotice] = useState<string | null>(null)
  const idem = useRef(newIdempotencyKey())

  const role = profile?.role ?? 'moderator'
  const maxDays = role === 'superadmin' ? 90 : role === 'moderator' ? 30 : 7
  const isAppeals = tab === 'appeals'
  const decidedView = lp.filters.decided === '1'

  const actions = useQuery({
    queryKey: ['sanctions', lp.page, lp.sort, lp.filters.view, lp.filters.type],
    queryFn: () => api<Page<SanctionItem>>('GET', `/sanctions${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, view: lp.filters.view, type: lp.filters.type })}`),
    enabled: !isAppeals, refetchInterval: 30_000,
  })
  const appeals = useQuery({
    queryKey: ['appeals', lp.page, lp.sort, decidedView],
    queryFn: () => api<Page<AppealItem>>('GET', `/appeals${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, status: decidedView ? 'decided' : 'pending' })}`),
    enabled: isAppeals, refetchInterval: 30_000,
  })
  const waiting = useQuery({ queryKey: ['appeals-waiting'], queryFn: () => api<Page<AppealItem>>('GET', '/appeals?status=pending&page_size=1'), refetchInterval: 30_000 })

  const refresh = (userId: string) => Promise.all(['sanctions', 'appeals', 'appeals-waiting', 'audit', 'users'].map((k) => qc.invalidateQueries({ queryKey: [k] })).concat(qc.invalidateQueries({ queryKey: ['user', userId] })))
  const open = (d: Dialog) => { idem.current = newIdempotencyKey(); setDialog(d) }
  async function submit(path: string, body: Record<string, unknown>, userId: string, msg: string) {
    await api('POST', path, body, { idempotencyKey: idem.current })
    setDialog(null); setNotice(msg); await refresh(userId)
  }
  const switchTab = (t: 'actions' | 'appeals') => { setParams(t === 'appeals' ? { tab: 'appeals' } : {}, { replace: true }); setNotice(null) }
  const small = 'inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px] hover:bg-background disabled:opacity-50'

  const actionColumns: ColumnDef<SanctionItem, unknown>[] = [
    { id: 'member', header: 'Member', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/users/${r.user.id}`} className="font-medium text-primary underline">{r.user.name}</Link><p className="text-[12px] text-muted">{r.user.id}</p></div> },
    { id: 'type', header: 'Action', cell: ({ row: { original: r } }) => <TypeBadge type={r.type} /> },
    { id: 'reason', header: 'Reason', cell: ({ row: { original: r } }) => r.reason },
    { id: 'issued_by', header: 'Issued by', cell: ({ row: { original: r } }) => r.issued_by_me ? 'You' : r.issued_by.name },
    { id: 'started_at', header: 'Started', cell: ({ row: { original: r } }) => formatDateIST(r.started_at) },
    { id: 'expires_at', header: 'Ends', cell: ({ row: { original: r } }) => lp.filters.view === 'ended' ? <span className="text-muted">{r.status === 'lifted' ? `Lifted. ${r.end_note}` : 'Ended'}</span> : <Expiry at={r.expires_at} /> },
    { id: 'appeal', header: 'Appeal', cell: ({ row: { original: r } }) => !r.appeal ? <span className="text-muted">None</span> : r.appeal.status === 'pending' ? <StatusBadge tone="warning">Waiting</StatusBadge> : <StatusBadge tone="neutral">{r.appeal.status === 'upheld' ? 'Upheld' : 'Overturned'}</StatusBadge> },
    { id: 'actions', header: 'Actions', cell: ({ row: { original: r } }) => {
      if (lp.filters.view === 'ended') return null
      const banLocked = r.type === 'ban' && !can('users.ban')
      if (banLocked) return <span className="text-[12px] text-muted">SuperAdmin only</span>
      return (
        <div className="flex flex-wrap gap-1">
          <button className={small} onClick={() => open({ kind: 'lift', row: r })}><Undo2 size={14} aria-hidden /> Lift</button>
          {r.type === 'suspension' && <button className={small} onClick={() => { setDays('3'); open({ kind: 'extend', row: r }) }}><CalendarPlus size={14} aria-hidden /> Extend</button>}
        </div>
      )
    } },
  ]
  const appealColumns: ColumnDef<AppealItem, unknown>[] = [
    { id: 'submitted_at', header: 'Waiting', cell: ({ row: { original: r } }) => <div className="leading-tight"><p className="font-medium">{formatWaiting(r.submitted_at)}</p><p className="text-[12px] text-muted">{formatDateTimeIST(r.submitted_at)}</p></div> },
    { id: 'member', header: 'Member', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/users/${r.user.id}`} className="font-medium text-primary underline">{r.user.name}</Link><p className="text-[12px] text-muted">{r.user.id}</p></div> },
    { id: 'against', header: 'Action appealed', cell: ({ row: { original: r } }) => <div className="leading-tight"><TypeBadge type={r.sanction.type} /><p className="text-[12px] text-muted">{r.sanction.reason}. Issued by {r.sanction.issued_by_me ? 'you' : r.sanction.issued_by.name}</p></div> },
    // Member text is always shown as plain text, never as HTML
    { id: 'message', header: "Member's statement", cell: ({ row: { original: r } }) => <p className="max-w-sm py-2">{r.message}</p> },
    { id: 'decide', header: decidedView ? 'Outcome' : 'Decision', cell: ({ row: { original: r } }) => {
      if (r.status !== 'pending') return <div className="leading-tight"><StatusBadge tone={r.status === 'upheld' ? 'neutral' : 'success'}>{r.status === 'upheld' ? 'Upheld' : 'Overturned'}</StatusBadge><p className="text-[12px] text-muted">{r.decided_by?.name}. {r.decision_reason}</p></div>
      if (!r.can_decide) return <p className="max-w-[16rem] text-[12px] text-muted">{r.blocked_reason}</p>
      return <div className="flex flex-wrap gap-1"><button className={small} onClick={() => open({ kind: 'uphold', row: r })}><Gavel size={14} aria-hidden /> Uphold</button><button className={`${small} text-success`} onClick={() => open({ kind: 'overturn', row: r })}><CheckCircle2 size={14} aria-hidden /> Overturn</button></div>
    } },
  ]

  const d = dialog
  return (
    <section>
      <PageHeader title="Suspensions and appeals" description="Active suspensions and bans, and member appeals against them. An appeal is always decided by a different reviewer than the one who issued the action." />
      <div role="tablist" aria-label="Sections" className="mb-4 flex gap-1 border-b border-border">
        <button role="tab" aria-selected={!isAppeals} onClick={() => switchTab('actions')} className={`h-10 px-4 ${!isAppeals ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted hover:text-foreground'}`}>Actions</button>
        <button role="tab" aria-selected={isAppeals} onClick={() => switchTab('appeals')} className={`h-10 px-4 ${isAppeals ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted hover:text-foreground'}`}>Appeals ({waiting.data?.total ?? 0} waiting)</button>
      </div>
      {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}

      {!isAppeals ? (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div className="w-48"><Field id="en-view" label="Show"><select id="en-view" value={lp.filters.view} onChange={(e) => lp.update({ view: e.target.value })} className={inputCls}><option value="">Active now</option><option value="ended">Lifted or ended</option></select></Field></div>
            <div className="w-48"><Field id="en-type" label="Action"><select id="en-type" value={lp.filters.type} onChange={(e) => lp.update({ type: e.target.value })} className={inputCls}><option value="">All</option><option value="suspension">Suspensions</option><option value="ban">Permanent bans</option></select></Field></div>
          </div>
          <DataTable columns={actionColumns} data={actions.data?.items} total={actions.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['expires_at', 'started_at']}
            onSort={lp.setSort} onPage={lp.setPage} loading={actions.isLoading} error={actions.error} onRetry={() => void actions.refetch()} emptyText="No actions match these filters." />
        </>
      ) : (
        <>
          <div className="mb-4 w-48"><Field id="ap-view" label="Show"><select id="ap-view" value={lp.filters.decided} onChange={(e) => lp.update({ decided: e.target.value })} className={inputCls}><option value="">Waiting for a decision</option><option value="1">Decided</option></select></Field></div>
          <DataTable columns={appealColumns} data={appeals.data?.items} total={appeals.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={decidedView ? [] : ['submitted_at']}
            onSort={lp.setSort} onPage={lp.setPage} loading={appeals.isLoading} error={appeals.error} onRetry={() => void appeals.refetch()} emptyText={decidedView ? 'No decided appeals yet.' : 'No appeals are waiting.'} />
        </>
      )}

      {d?.kind === 'lift' && <ConfirmDialog title={`Lift the ${d.row.type === 'ban' ? 'ban' : 'suspension'} on ${d.row.user.name}`} description="Access is restored straight away. Any appeal waiting on it is closed." confirmLabel="Lift now" onClose={() => setDialog(null)}
        onConfirm={(v: ConfirmValues) => submit(`/sanctions/${d.row.id}/lift`, { ...v }, d.row.user.id, `Lifted the action on ${d.row.user.name}.`)} />}
      {d?.kind === 'extend' && (
        <ConfirmDialog title={`Extend the suspension on ${d.row.user.name}`} description={`${ROLE_LABEL[role]} can suspend for up to ${maxDays} days in total, counted from the start.`} confirmLabel="Extend" destructive onClose={() => setDialog(null)}
          onConfirm={(v: ConfirmValues) => submit(`/sanctions/${d.row.id}/extend`, { ...v, days: Number(days) }, d.row.user.id, `Extended the suspension on ${d.row.user.name} by ${days} days.`)}>
          <Field id="ex-days" label="Add"><select id="ex-days" value={days} onChange={(e) => setDays(e.target.value)} className={inputCls}>{[1, 3, 7, 14, 30].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'day' : 'days'}</option>)}</select></Field>
        </ConfirmDialog>
      )}
      {d?.kind === 'uphold' && <ConfirmDialog title={`Uphold the action on ${d.row.user.name}`} description="The action stays in place. The member is told your decision and reason." confirmLabel="Uphold" onClose={() => setDialog(null)}
        onConfirm={(v: ConfirmValues) => submit(`/appeals/${d.row.id}/decision`, { decision: 'uphold', ...v }, d.row.user.id, `Upheld the action on ${d.row.user.name}.`)} />}
      {d?.kind === 'overturn' && <ConfirmDialog title={`Overturn the action on ${d.row.user.name}`} description="The action is lifted now and the member regains access. They are told your reason." confirmLabel="Overturn" onClose={() => setDialog(null)}
        onConfirm={(v: ConfirmValues) => submit(`/appeals/${d.row.id}/decision`, { decision: 'overturn', ...v }, d.row.user.id, `Overturned the action on ${d.row.user.name}.`)} />}
    </section>
  )
}
