import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Download, ShieldCheck, X } from 'lucide-react'
import { api, ApiError } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateIST, formatDateTimeIST } from '@/lib/format'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls, primaryBtn } from '@/components/Field'
import { SlaTimer } from '@/components/SlaTimer'
import { StatusBadge } from '@/components/StatusBadge'
import { PlanBadge, UserStatusBadge, VerificationBadge } from '@/features/users/badges'
import { PrivacyStatus } from './PrivacyPage'
import { FULFIL_LABEL, METHODS, type PrivacyDetail } from './types'

type Dialog = 'verify' | 'fulfil' | 'reject'

export function PrivacyDetailPage() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [method, setMethod] = useState('')
  const [link, setLink] = useState<{ url: string; expires: string } | null>(null)
  const query = useQuery({ queryKey: ['privacy-request', id], queryFn: () => api<PrivacyDetail>('GET', `/privacyrequests/${encodeURIComponent(id)}`), refetchInterval: 30_000 })
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['privacy-request', id] }), qc.invalidateQueries({ queryKey: ['privacy'] }), qc.invalidateQueries({ queryKey: ['audit'] }), qc.invalidateQueries({ queryKey: ['users'] })])

  if (query.isLoading) return <p role="status" className="text-muted">Loading request…</p>
  if (query.error instanceof ApiError && query.error.status === 404) return <section><h1 className="mb-2 text-[24px] font-semibold">Not found</h1><p className="mb-4 text-muted">This request does not exist.</p><Link to="/privacy" className="text-primary underline">Back to privacy requests</Link></section>
  if (query.error || !query.data) return <section role="alert"><p className="mb-2 text-destructive">{errorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></section>

  const r = query.data
  const open = r.status === 'received' || r.status === 'identity_verified'
  const needsCode = r.type === 'deletion' || r.type === 'access' || r.type === 'export'
  const btn = 'inline-flex h-9 items-center gap-1 rounded-control border border-border px-3 hover:bg-background'

  async function patch(body: Record<string, unknown>) {
    try { return await api<{ download_url?: string; expires_at?: string }>('PATCH', `/privacyrequests/${encodeURIComponent(id)}`, body) }
    catch (e) { if (e instanceof ApiError && e.status === 409) await refresh(); throw e } // show what the other reviewer did
  }

  return (
    <section className="space-y-4">
      <Link to="/privacy" className="inline-flex items-center gap-1 text-muted hover:text-foreground"><ArrowLeft size={16} aria-hidden /> Privacy requests</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold">{r.type_label}</h1>
          <p className="text-muted">{r.id}, received {formatDateTimeIST(r.received_at)} by {r.channel.toLowerCase()}</p>
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <PrivacyStatus status={r.status} />
            {r.due_at && <SlaTimer createdAt={r.received_at} dueAt={r.due_at} resolvedAt={r.resolved_at} prefix="Delete" />}
            {!r.due_at && <span className="text-muted">No fixed deadline</span>}
          </div>
        </div>
        {open && (
          <div className="flex flex-wrap gap-2">
            {r.status === 'received' && <button onClick={() => { setMethod(''); setDialog('verify') }} className={primaryBtn.replace('h-11', 'h-9')}><ShieldCheck size={16} className="mr-1 inline" aria-hidden /> Verify identity</button>}
            {r.status === 'identity_verified' && <button onClick={() => setDialog('fulfil')} className={primaryBtn.replace('h-11', 'h-9')}>{FULFIL_LABEL[r.type]}</button>}
            <button onClick={() => setDialog('reject')} className={`${btn} text-destructive`}><X size={16} aria-hidden /> Reject</button>
          </div>
        )}
      </div>

      {link && <p role="status" className="flex flex-wrap items-center gap-2 rounded-control border border-border bg-card p-3"><Download size={16} aria-hidden /> Data ready. <a href={link.url} download={`${r.id}.csv`} className="text-primary underline">Download CSV</a>, link expires {formatDateTimeIST(link.expires)}.</p>}
      {r.status === 'received' && <p role="status" className="rounded-control border border-border bg-card p-3">Confirm that the person asking really owns this account before doing anything else.</p>}
      {!open && <p role="status" className="rounded-control border border-border bg-card p-3">This request was {r.status === 'fulfilled' ? 'fulfilled' : 'rejected'}. {r.outcome}</p>}

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          <section className="rounded-card border border-border bg-card p-4">
            <h2 className="mb-2 text-[16px] font-semibold">What was asked</h2>
            {r.type === 'correction' && <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1"><dt className="text-muted">Field</dt><dd>{r.details.field}</dd><dt className="text-muted">Now</dt><dd>{r.details.current}</dd><dt className="text-muted">Should be</dt><dd className="font-medium">{r.details.requested}</dd></dl>}
            {r.type === 'consent_withdrawal' && <p>The member withdraws consent for: <strong>{r.details.purpose}</strong>. Stop using their data for this purpose.</p>}
            {r.type === 'access' && <p>The member wants to see the data we hold about them.</p>}
            {r.type === 'export' && <p>The member wants a copy of their data they can keep or move elsewhere.</p>}
            {r.type === 'deletion' && <p>The member wants their account and personal data deleted.</p>}
          </section>
          {r.retention && (
            <section className="rounded-card border border-warning bg-card p-4">
              <h2 className="mb-2 flex items-center gap-2 text-[16px] font-semibold text-warning"><AlertTriangle size={16} aria-hidden /> What is kept after deletion</h2>
              {r.retention.payment_records > 0
                ? <p>{r.retention.payment_records} payment record{r.retention.payment_records > 1 ? 's' : ''} stay on file for {r.retention.keep_years} years (until about {formatDateIST(r.retention.keep_until!)}) as the law requires. Everything else is deleted.</p>
                : <p>This member has no payment records, so everything is deleted.</p>}
            </section>
          )}
          <section className="rounded-card border border-border bg-card p-4">
            <h2 className="mb-2 text-[16px] font-semibold">Identity check</h2>
            {r.identity ? <p className="flex flex-wrap items-center gap-2"><StatusBadge tone="success">Verified</StatusBadge> {METHODS.find(([v]) => v === r.identity!.method)?.[1] ?? r.identity.method}, by {r.identity.verified_by}, {formatDateTimeIST(r.identity.at)}</p> : <p className="text-muted">Not checked yet.</p>}
          </section>
        </div>
        <div className="space-y-4">
          <section className="h-fit rounded-card border border-border bg-card p-4">
            <h2 className="mb-3 text-[16px] font-semibold">Member</h2>
            <p className="font-medium">{r.member.name}</p><p className="mb-3 text-muted">{r.member.id}</p>
            <div className="mb-3 flex flex-wrap items-center gap-4">{r.member.status !== 'deleted' ? <UserStatusBadge status={r.member.status} /> : <StatusBadge tone="neutral">Deleted</StatusBadge>}<PlanBadge plan={r.member.plan} /><VerificationBadge value={r.member.verification} /></div>
            {r.member.status !== 'deleted' && <Link to={`/users/${r.member.id}`} className="text-primary underline">Open user profile</Link>}
          </section>
          <section className="h-fit rounded-card border border-border bg-card p-4">
            <h2 className="mb-3 text-[16px] font-semibold">Activity</h2>
            <ol className="space-y-3">{r.timeline.map((e, i) => <li key={i}><p>{e.text}</p><p className="text-[12px] text-muted">{e.actor}, {formatDateTimeIST(e.at)}</p></li>)}</ol>
          </section>
        </div>
      </div>

      {dialog === 'verify' && (
        <ConfirmDialog title="Verify identity" description="Confirm that the person asking is the owner of this account." confirmLabel="Identity confirmed" reasonOptional onClose={() => setDialog(null)}
          onConfirm={async (v) => { if (!method) throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', { method: 'Choose how identity was confirmed' }); await patch({ action: 'verify_identity', method, reason: v.reason || undefined }); setDialog(null); await refresh() }}>
          {(f) => <Field id="pv-method" label="How was it confirmed?" error={f.method}><select id="pv-method" value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls}><option value="">Choose</option>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>}
        </ConfirmDialog>
      )}
      {dialog === 'fulfil' && (
        <ConfirmDialog title={FULFIL_LABEL[r.type]} destructive={r.type === 'deletion'} requireTotp={needsCode} confirmLabel={FULFIL_LABEL[r.type]} reasonLabel="Note for the record" reasonHint="Saved in the audit log." onClose={() => setDialog(null)}
          description={r.type === 'deletion' ? `This cannot be undone. ${r.member.name}'s account and personal data are deleted${r.retention?.payment_records ? `, except ${r.retention.payment_records} payment record(s) kept for ${r.retention.keep_years} years` : ''}.` : r.type === 'access' || r.type === 'export' ? 'Creates a download link that expires soon. Handing over data needs a fresh authenticator code.' : r.type === 'correction' ? 'Changes the member’s data as they asked.' : 'Stops using the member’s data for this purpose.'}
          onConfirm={async (v) => { const res = await patch({ action: 'fulfil', ...v }); if (res.download_url) setLink({ url: res.download_url, expires: res.expires_at! }); setDialog(null); await refresh() }} />
      )}
      {dialog === 'reject' && (
        <ConfirmDialog title="Reject this request" description="Closes the request. The member is told why." confirmLabel="Reject request" destructive reasonLabel="Reason shown to the member" reasonHint="The member receives this reason. It is also saved in the audit log." onClose={() => setDialog(null)}
          onConfirm={async (v) => { await patch({ action: 'reject', ...v }); setDialog(null); await refresh() }} />
      )}
    </section>
  )
}
