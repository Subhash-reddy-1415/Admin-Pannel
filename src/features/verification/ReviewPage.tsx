import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, Lock, RotateCcw, Upload, X } from 'lucide-react'
import { api, ApiError } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateTimeIST } from '@/lib/format'
import { ConfirmDialog, type ConfirmValues } from '@/components/ConfirmDialog'
import { Field, inputCls } from '@/components/Field'
import { StatusBadge } from '@/components/StatusBadge'
import { PlanBadge } from '@/features/users/badges'
import { PhotoTile, WatermarkedImage } from '@/features/users/Media'
import type { VerificationDetail, VerificationItem } from './types'

type Dialog = 'approve' | 'reject' | 'reupload'
const REJECT_REASONS = ['Name does not match', 'Photo does not match', 'Document expired', 'Document looks altered', 'Other']
const REUPLOAD_REASONS = ['Document unreadable', 'Document cut off', 'Wrong document type', 'Other']
const DONE: Record<VerificationItem['status'], string> = { pending: '', approved: 'approved', rejected: 'rejected', reupload: 'sent back for a new upload' }

export function ReviewPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const query = useQuery({ queryKey: ['verification', id], queryFn: () => api<VerificationDetail>('GET', `/verifications/${encodeURIComponent(id)}`), refetchInterval: 30_000 })
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['verification', id] }), qc.invalidateQueries({ queryKey: ['verifications'] })])

  if (query.isLoading) return <p role="status" className="text-muted">Loading request…</p>
  if (query.error instanceof ApiError && query.error.status === 404) {
    return <section><h1 className="mb-2 text-[24px] font-semibold">Not found</h1><p className="mb-4 text-muted">This request does not exist.</p><Link to="/verification" className="text-primary underline">Back to the queue</Link></section>
  }
  if (query.error || !query.data) return <section role="alert"><p className="mb-2 text-destructive">{errorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></section>

  const v = query.data
  const open = v.status === 'pending'
  const canDecide = open && v.mine
  const lockedByOther = open && !!v.claimed_by && !v.mine

  async function claim() {
    setBusy(true); setError(null)
    try { await api('POST', `/verifications/${id}/claim`); await refresh() } catch (e) { setError(errorMessage(e)); await refresh() } finally { setBusy(false) }
  }
  async function release() {
    setBusy(true)
    try { await api('POST', `/verifications/${id}/release`); await qc.invalidateQueries({ queryKey: ['verifications'] }); navigate('/verification') } finally { setBusy(false) }
  }
  async function decide(decision: Dialog, vals: ConfirmValues) {
    try {
      await api('POST', `/verifications/${id}/decision`, { decision, reason: vals.reason, reason_code: code || undefined })
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) await refresh() // show what the other reviewer did
      throw e
    }
    await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['audit'] }), qc.invalidateQueries({ queryKey: ['users'] }), qc.invalidateQueries({ queryKey: ['user', v.user.id] })])
    navigate('/verification', { state: { notice: `${v.user.name} was ${DONE[decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'reupload']}.` } })
  }
  const btn = 'inline-flex h-10 items-center gap-2 rounded-control px-4 font-medium disabled:opacity-60'
  const reasons = dialog === 'reupload' ? REUPLOAD_REASONS : REJECT_REASONS
  const reasonPicker = (
    <Field id="v-code" label="Reason type" hint="The member sees this reason."><select id="v-code" value={code} onChange={(e) => setCode(e.target.value)} className={inputCls}><option value="">Choose a reason</option>{reasons.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
  )
  const start = (d: Dialog) => { setCode(''); setDialog(d) }

  return (
    <section className="space-y-4">
      <Link to="/verification" className="inline-flex items-center gap-1 text-muted hover:text-foreground"><ArrowLeft size={16} aria-hidden /> Verification queue</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold">Review {v.user.name}</h1>
          <p className="text-muted">{v.id}, submitted {formatDateTimeIST(v.submitted_at)}</p>
        </div>
        {canDecide && (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => start('approve')} className={`${btn} bg-success text-background`}><Check size={16} aria-hidden /> Approve</button>
            <button onClick={() => start('reupload')} className={`${btn} border border-border`}><Upload size={16} aria-hidden /> Request re-upload</button>
            <button onClick={() => start('reject')} className={`${btn} border border-border text-destructive`}><X size={16} aria-hidden /> Reject</button>
          </div>
        )}
      </div>

      {error && <p role="alert" className="rounded-control border border-destructive p-3 text-destructive">{error}</p>}
      {!open && <p role="status" className="rounded-control border border-border bg-card p-3">This request was already handled ({v.status === 'approved' ? 'approved' : v.status === 'rejected' ? 'rejected' : 'sent back for a new upload'}). No further action is needed.</p>}
      {lockedByOther && <p role="status" className="flex items-center gap-2 rounded-control border border-warning bg-card p-3 text-warning"><Lock size={16} aria-hidden /> {v.claimed_by!.name} is reviewing this request, so you cannot decide on it.</p>}
      {open && !v.claimed_by && (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded-control border border-border bg-card p-3">Claim this request to review it. <button onClick={() => void claim()} disabled={busy} className="h-9 rounded-control bg-primary px-4 font-medium text-primary-foreground disabled:opacity-60">Claim</button></p>
      )}
      {canDecide && (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded-control border border-border bg-card p-3"><StatusBadge tone="info">You hold this review</StatusBadge> until {formatDateTimeIST(v.claim_expires_at!)}.
          <button onClick={() => void release()} disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-control border border-border px-3 hover:bg-background disabled:opacity-60"><RotateCcw size={14} aria-hidden /> Release</button></p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-3 text-[16px] font-semibold">{v.document.kind}</h2>
          {canDecide || !open
            ? <WatermarkedImage userId={v.user.id} docId={v.document.id} title={v.document.kind} />
            : <p className="grid h-64 place-items-center rounded-control border border-border text-center text-muted">Claim the request to open the document.</p>}
          <p className="mt-2 text-[12px] text-muted">Opened with a short-lived link and marked with your staff ID.</p>
        </section>
        <div className="space-y-4">
          <section className="rounded-card border border-border bg-card p-4">
            <h2 className="mb-1 text-[16px] font-semibold">Profile to match</h2>
            <p className="mb-3 flex flex-wrap items-center gap-3 text-muted">{v.user.id}, {v.user.age}, {v.user.gender}, {v.user.city}{v.user.tenant ? `, ${v.user.tenant.name}` : ''} <PlanBadge plan={v.user.plan} /></p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
              <dt className="text-muted">Name</dt><dd className="font-medium">{v.user.name}</dd>
              {Object.entries(v.profile).map(([k, val]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{val}</dd></div>)}
            </dl>
            <p className="mt-3 text-[12px] text-muted">Check that the name, age and photo match the document.</p>
          </section>
          <section className="rounded-card border border-border bg-card p-4">
            <h2 className="mb-3 text-[16px] font-semibold">Photos</h2>
            <div className="flex flex-wrap gap-4">{v.photos.map((p) => <PhotoTile key={p.id} userId={v.user.id} {...p} />)}</div>
          </section>
        </div>
      </div>

      {dialog === 'approve' && <ConfirmDialog title={`Approve ${v.user.name}`} description="The profile gets the verified badge." confirmLabel="Approve" reasonOptional onClose={() => setDialog(null)} onConfirm={(vals) => decide('approve', vals)} />}
      {dialog === 'reject' && <ConfirmDialog title={`Reject ${v.user.name}`} description="The member is told their verification was rejected and why." confirmLabel="Reject" destructive onClose={() => setDialog(null)} onConfirm={(vals) => decide('reject', vals)}>{reasonPicker}</ConfirmDialog>}
      {dialog === 'reupload' && <ConfirmDialog title={`Ask ${v.user.name} to upload again`} description="The member is asked to send a clearer or different document." confirmLabel="Request re-upload" onClose={() => setDialog(null)} onConfirm={(vals) => decide('reupload', vals)}>{reasonPicker}</ConfirmDialog>}
    </section>
  )
}
