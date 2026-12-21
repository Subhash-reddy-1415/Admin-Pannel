import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, ShieldOff, X } from 'lucide-react'
import { api, ApiError } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateTimeIST } from '@/lib/format'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { ConsentBadge, LinkBadge, ParentVerificationBadge } from './badges'
import type { GuardianDetail } from './types'

type Dialog = 'approve' | 'reject' | 'revoke'

export function GuardianDetailPage() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [chosen, setChosen] = useState<string[]>([])
  const query = useQuery({ queryKey: ['guardian', id], queryFn: () => api<GuardianDetail>('GET', `/guardian-links/${encodeURIComponent(id)}`), refetchInterval: 30_000 })
  const refresh = async () => { await Promise.all(['guardian', 'guardians', 'audit', 'user'].map((k) => qc.invalidateQueries({ queryKey: k === 'guardian' ? ['guardian', id] : [k] }))) }

  if (query.isLoading) return <p role="status" className="text-muted">Loading…</p>
  if (query.error instanceof ApiError && query.error.status === 404) return <section><h1 className="mb-2 text-[24px] font-semibold">Not found</h1><p className="mb-4 text-muted">This link does not exist.</p><Link to="/guardians" className="text-primary underline">Back to parent links</Link></section>
  if (query.error || !query.data) return <section role="alert"><p className="mb-2 text-destructive">{errorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></section>

  const l = query.data
  const consentOk = l.consent.status === 'given'
  const parentOk = l.parent.verification === 'verified'
  const canApprove = l.status === 'requested' && consentOk && parentOk
  const btn = 'inline-flex h-9 items-center gap-1 rounded-control px-3 font-medium disabled:opacity-50'

  async function patch(body: Record<string, unknown>) {
    try { await api('PATCH', `/guardian-links/${encodeURIComponent(id)}`, body) }
    catch (e) { if (e instanceof ApiError && e.status === 409) await refresh(); throw e } // show what the other reviewer did
    setDialog(null); await refresh()
  }
  const check = (ok: boolean, yes: string, no: string) => ok
    ? <p className="flex items-center gap-2 text-success"><CheckCircle2 size={16} aria-hidden /> {yes}</p>
    : <p className="flex items-center gap-2 text-destructive"><X size={16} aria-hidden /> {no}</p>

  return (
    <section className="space-y-4">
      <Link to="/guardians" className="inline-flex items-center gap-1 text-muted hover:text-foreground"><ArrowLeft size={16} aria-hidden /> Parent links</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold">{l.parent.name} ({l.parent.relation}) and {l.child.name}</h1>
          <p className="text-muted">{l.id}, asked {formatDateTimeIST(l.requested_at)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-4"><LinkBadge status={l.status} /><ConsentBadge status={l.consent.status} /><ParentVerificationBadge value={l.parent.verification} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {l.status === 'requested' && <button disabled={!canApprove} onClick={() => { setChosen(l.consent.fields); setDialog('approve') }} className={`${btn} bg-success text-background`}><Check size={16} aria-hidden /> Approve</button>}
          {l.status === 'requested' && <button onClick={() => setDialog('reject')} className={`${btn} border border-border text-destructive`}><X size={16} aria-hidden /> Reject</button>}
          {l.status === 'approved' && <button onClick={() => setDialog('revoke')} className={`${btn} border border-border text-destructive`}><ShieldOff size={16} aria-hidden /> Revoke access</button>}
        </div>
      </div>

      {l.needs_attention && <p role="alert" className="flex items-start gap-2 rounded-control border border-destructive p-3 text-destructive"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden /> {l.child.name} withdrew consent, but this parent can still see their profile. Revoke access now.</p>}
      {l.status === 'requested' && !canApprove && <p role="status" className="rounded-control border border-border bg-card p-3">This request cannot be approved yet. See the checks below. You can still reject it.</p>}
      {l.note && l.status !== 'approved' && l.status !== 'requested' && <p role="status" className="rounded-control border border-border bg-card p-3">{l.note}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-2 text-[16px] font-semibold">Before approving</h2>
          <div className="space-y-1">
            {check(consentOk, 'The adult member agreed', l.consent.status === 'pending' ? 'The member has not answered yet' : l.consent.status === 'declined' ? 'The member declined' : 'The member withdrew consent')}
            {check(parentOk, 'The parent is verified', l.parent.verification === 'pending' ? 'The parent is not verified yet' : 'The parent was rejected')}
          </div>
          <p className="mt-3 text-[12px] text-muted">Without the member's consent a parent can never be linked. You can only narrow what a parent sees, never add to what the member agreed to.</p>
        </section>
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-2 text-[16px] font-semibold">What the member agreed to share</h2>
          {l.consent.fields.length ? <ul className="list-inside list-disc">{l.consent.fields.map((f) => <li key={f}>{f}</li>)}</ul> : <p className="text-muted">Nothing: the member has not agreed to share anything.</p>}
          {l.status === 'approved' && <p className="mt-3"><strong>The parent can currently see:</strong> {l.shared_fields.join(', ')}</p>}
        </section>
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-2 text-[16px] font-semibold">Parent</h2>
          <p className="font-medium">{l.parent.name}</p><p className="mb-2 text-muted">{l.parent.relation}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1"><dt className="text-muted">Phone</dt><dd>{l.parent.phone_masked}</dd><dt className="text-muted">Email</dt><dd>{l.parent.email_masked}</dd></dl>
        </section>
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-2 text-[16px] font-semibold">Member</h2>
          <p className="font-medium">{l.child.name}</p><p className="mb-2 text-muted">{l.child.id}, {l.child.age}</p>
          <Link to={`/users/${l.child.id}`} className="text-primary underline">Open user profile</Link>
        </section>
      </div>
      <section className="rounded-card border border-border bg-card p-4">
        <h2 className="mb-3 text-[16px] font-semibold">Activity</h2>
        <ol className="space-y-3">{l.timeline.map((e, i) => <li key={i}><p>{e.text}</p><p className="text-[12px] text-muted">{e.actor}, {formatDateTimeIST(e.at)}</p></li>)}</ol>
      </section>

      {dialog === 'approve' && (
        <ConfirmDialog title={`Approve ${l.parent.name}`} description={`${l.parent.name} will be able to see the fields below on ${l.child.name}'s profile, and nothing else.`} confirmLabel="Approve link" reasonOptional onClose={() => setDialog(null)}
          onConfirm={(v) => patch({ action: 'approve', fields: chosen, reason: v.reason || undefined })}>
          {(f) => (
            <fieldset className="space-y-2"><legend className="mb-1 font-medium">What the parent can see</legend>
              {l.consent.fields.map((fld) => <label key={fld} className="flex items-center gap-2"><input type="checkbox" checked={chosen.includes(fld)} onChange={(e) => setChosen(e.target.checked ? [...chosen, fld] : chosen.filter((x) => x !== fld))} /> {fld}</label>)}
              {f.fields && <p role="alert" className="text-[12px] text-destructive">{f.fields}</p>}
              {f.consent && <p role="alert" className="text-[12px] text-destructive">{f.consent}</p>}
              {f.parent && <p role="alert" className="text-[12px] text-destructive">{f.parent}</p>}
            </fieldset>
          )}
        </ConfirmDialog>
      )}
      {dialog === 'reject' && <ConfirmDialog title={`Reject ${l.parent.name}`} description="The request is closed. The parent and the member are told why." confirmLabel="Reject request" destructive reasonLabel="Reason" onClose={() => setDialog(null)} onConfirm={(v) => patch({ action: 'reject', reason: v.reason })} />}
      {dialog === 'revoke' && <ConfirmDialog title={`Revoke access for ${l.parent.name}`} description="The parent loses access to the member's profile straight away." confirmLabel="Revoke access" destructive onClose={() => setDialog(null)} onConfirm={(v) => patch({ action: 'revoke', reason: v.reason })} />}
    </section>
  )
}
