import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, FileCheck2, Mail, UserCheck, UserPlus } from 'lucide-react'
import { api, ApiError, type Page } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateTimeIST } from '@/lib/format'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls } from '@/components/Field'
import { SlaTimer } from '@/components/SlaTimer'
import { StatusBadge } from '@/components/StatusBadge'
import { GrievanceStatus } from './GrievancesPage'
import { OUTCOMES, type GrievanceDetail } from './types'

type Dialog = 'acknowledge' | 'assign' | 'order' | 'resolve'

export function GrievanceDetailPage() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [assignee, setAssignee] = useState('')
  const [outcome, setOutcome] = useState('')
  const [order, setOrder] = useState({ authority: '', reference: '', order_date: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const query = useQuery({ queryKey: ['grievance', id], queryFn: () => api<GrievanceDetail>('GET', `/grievances/${encodeURIComponent(id)}`), refetchInterval: 30_000 })
  const people = useQuery({ queryKey: ['grievance-assignees'], queryFn: () => api<Page<{ id: string; name: string; role: string }>>('GET', '/grievances/assignees'), enabled: dialog === 'assign' })
  const refresh = () => Promise.all(['grievance', 'grievances', 'audit'].map((k) => qc.invalidateQueries({ queryKey: k === 'grievance' ? ['grievance', id] : [k] })))

  if (query.isLoading) return <p role="status" className="text-muted">Loading ticket…</p>
  if (query.error instanceof ApiError && query.error.status === 404) return <section><h1 className="mb-2 text-[24px] font-semibold">Not found</h1><p className="mb-4 text-muted">This ticket does not exist.</p><Link to="/grievances" className="text-primary underline">Back to grievances</Link></section>
  if (query.error || !query.data) return <section role="alert"><p className="mb-2 text-destructive">{errorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></section>

  const g = query.data
  const open = g.status !== 'resolved'
  const btn = 'inline-flex h-9 items-center gap-1 rounded-control border border-border px-3 hover:bg-background disabled:opacity-60'

  async function patch(body: Record<string, unknown>) {
    try { await api('PATCH', `/grievances/${encodeURIComponent(id)}`, body) }
    catch (e) { if (e instanceof ApiError && e.status === 409) await refresh(); throw e } // show what the other reviewer did
    setDialog(null); await refresh()
  }
  async function quickAck() { setBusy(true); setError(null); try { await patch({ action: 'acknowledge' }) } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) } }
  const invalid = (details: Record<string, string>) => new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', details) // reported next to the field by the dialog

  return (
    <section className="space-y-4">
      <Link to="/grievances" className="inline-flex items-center gap-1 text-muted hover:text-foreground"><ArrowLeft size={16} aria-hidden /> Grievances</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold">{g.subject}</h1>
          <p className="text-muted">{g.id}, {g.category_label}, received {formatDateTimeIST(g.received_at)} by {g.channel.toLowerCase()}</p>
          <div className="mt-2 flex flex-wrap items-center gap-4"><GrievanceStatus status={g.status} /><span className="text-muted">Assigned to {g.mine ? 'you' : g.assignee?.name ?? 'nobody yet'}</span></div>
        </div>
        {open && (
          <div className="flex flex-wrap gap-2">
            {!g.acknowledged_at && <button disabled={busy} onClick={() => void quickAck()} className={btn}><Mail size={16} aria-hidden /> Acknowledge</button>}
            <button onClick={() => { setAssignee(''); setDialog('assign') }} className={btn}><UserPlus size={16} aria-hidden /> Assign</button>
            {g.order_required && !g.order && <button onClick={() => { setOrder({ authority: '', reference: '', order_date: '' }); setDialog('order') }} className={btn}><FileCheck2 size={16} aria-hidden /> Record order</button>}
            <button onClick={() => { setOutcome(''); setDialog('resolve') }} className="inline-flex h-9 items-center gap-1 rounded-control bg-primary px-3 font-medium text-primary-foreground"><CheckCircle2 size={16} aria-hidden /> Resolve</button>
          </div>
        )}
      </div>

      {error && <p role="alert" className="rounded-control border border-destructive p-3 text-destructive">{error}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-1 text-[16px] font-semibold">Acknowledge within {g.ack_hours} hours</h2>
          {g.acknowledged_at ? <p className="flex items-center gap-2 text-success"><CheckCircle2 size={14} aria-hidden /> Acknowledged {formatDateTimeIST(g.acknowledged_at)}</p> : <SlaTimer createdAt={g.received_at} dueAt={g.ack_due_at} />}
        </section>
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-1 text-[16px] font-semibold">{g.resolve_rule}</h2>
          <SlaTimer createdAt={g.received_at} dueAt={g.resolve_due_at} resolvedAt={g.resolved_at} />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          <section className="rounded-card border border-border bg-card p-4">
            <h2 className="mb-2 text-[16px] font-semibold">Complaint</h2>
            {/* Complainant text is always shown as plain text, never as HTML */}
            <p>{g.description}</p>
            <p className="mt-3 text-[12px] text-muted">From {g.complainant.name} ({g.complainant.contact_masked})</p>
            {g.related_user && <p className="mt-1 text-[12px]">About member <Link to={`/users/${g.related_user.id}`} className="text-primary underline">{g.related_user.name} ({g.related_user.id})</Link></p>}
          </section>
          {g.order_required && (
            <section className="rounded-card border border-border bg-card p-4">
              <h2 className="mb-2 text-[16px] font-semibold">Order on record</h2>
              {g.order ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
                  <dt className="text-muted">Issued by</dt><dd>{g.order.authority}</dd><dt className="text-muted">Reference</dt><dd>{g.order.reference}</dd><dt className="text-muted">Order date</dt><dd>{g.order.order_date}</dd>
                  <dt className="text-muted">Summary</dt><dd>{g.order.summary}</dd><dt className="text-muted">Recorded</dt><dd>{g.order.recorded_by}, {formatDateTimeIST(g.order.recorded_at)}</dd>
                </dl>
              ) : <p className="text-warning">No order recorded yet. Record it before resolving this ticket.</p>}
            </section>
          )}
          {g.resolution && (
            <section className="rounded-card border border-border bg-card p-4">
              <h2 className="mb-2 text-[16px] font-semibold">Resolution</h2>
              <p><StatusBadge tone="success">{OUTCOMES.find(([v]) => v === g.resolution!.outcome)?.[1] ?? g.resolution.outcome}</StatusBadge></p>
              <p className="mt-2">{g.resolution.message}</p>
            </section>
          )}
        </div>
        <section className="h-fit rounded-card border border-border bg-card p-4">
          <h2 className="mb-3 text-[16px] font-semibold">Activity</h2>
          <ol className="space-y-3">{g.timeline.map((e, i) => <li key={i}><p>{e.text}</p><p className="text-[12px] text-muted">{e.actor}, {formatDateTimeIST(e.at)}</p></li>)}</ol>
        </section>
      </div>

      {dialog === 'assign' && (
        <ConfirmDialog title="Assign this ticket" description="Choose who handles it. They are shown as the owner." confirmLabel="Assign" reasonOptional onClose={() => setDialog(null)}
          onConfirm={(v) => patch({ action: 'assign', assignee_id: assignee || undefined, reason: v.reason || undefined })}>
          {(f) => <Field id="as-who" label="Assign to" error={f.assignee_id}><select id="as-who" value={assignee} onChange={(e) => setAssignee(e.target.value)} className={inputCls}><option value="">Me</option>{people.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role})</option>)}</select></Field>}
        </ConfirmDialog>
      )}
      {dialog === 'order' && (
        <ConfirmDialog title="Record the order" description="Keep the details of the order so the removal can be shown to the authority later." confirmLabel="Save order" reasonLabel="What the order requires" reasonHint="Saved in the audit log." onClose={() => setDialog(null)}
          onConfirm={(v) => {
            const missing: Record<string, string> = {}
            if (!order.authority.trim()) missing.authority = 'Enter the court or authority'
            if (!order.reference.trim()) missing.reference = 'Enter the order reference'
            if (!order.order_date) missing.order_date = 'Enter the order date'
            if (Object.keys(missing).length) return Promise.reject(invalid(missing))
            return patch({ action: 'record_order', ...order, reason: v.reason })
          }}>
          {(f) => (
            <>
              <Field id="or-auth" label="Court or authority" error={f.authority}><input id="or-auth" value={order.authority} onChange={(e) => setOrder({ ...order, authority: e.target.value })} className={inputCls} /></Field>
              <Field id="or-ref" label="Order reference" error={f.reference}><input id="or-ref" value={order.reference} onChange={(e) => setOrder({ ...order, reference: e.target.value })} className={inputCls} /></Field>
              <Field id="or-date" label="Order date" error={f.order_date}><input id="or-date" type="date" value={order.order_date} onChange={(e) => setOrder({ ...order, order_date: e.target.value })} className={inputCls} /></Field>
            </>
          )}
        </ConfirmDialog>
      )}
      {dialog === 'resolve' && (
        <ConfirmDialog title="Resolve this ticket" description="Closes the ticket and sends your message to the complainant. If it was not acknowledged yet, this counts as the acknowledgement." confirmLabel="Resolve" reasonLabel="Message to the complainant" reasonHint="They receive this message. It is also saved in the audit log." onClose={() => setDialog(null)}
          onConfirm={(v) => outcome ? patch({ action: 'resolve', outcome, reason: v.reason }) : Promise.reject(invalid({ outcome: 'Choose what was done' }))}>
          {(f) => (
            <>
              <Field id="rs-out" label="What was done" error={f.outcome ?? f.order}><select id="rs-out" value={outcome} onChange={(e) => setOutcome(e.target.value)} className={inputCls}><option value="">Choose</option>{OUTCOMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
              {g.order_required && !g.order && <p className="flex items-center gap-2 text-warning"><UserCheck size={16} aria-hidden /> Record the order first, or this will be refused.</p>}
            </>
          )}
        </ConfirmDialog>
      )}
    </section>
  )
}
