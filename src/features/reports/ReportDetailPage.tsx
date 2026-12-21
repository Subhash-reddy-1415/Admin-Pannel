import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowUpRight, Flag, Pause, UserCheck, X } from 'lucide-react'
import { api, ApiError, newIdempotencyKey } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateTimeIST } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'
import { ConfirmDialog, type ConfirmValues } from '@/components/ConfirmDialog'
import { Field, inputCls } from '@/components/Field'
import { SlaTimer } from '@/components/SlaTimer'
import { StatusBadge } from '@/components/StatusBadge'
import { useAuth } from '@/features/auth/AuthProvider'
import { UserStatusBadge, VerificationBadge } from '@/features/users/badges'
import { PhotoTile } from '@/features/users/Media'
import { ReportStatus, SeverityBadge } from './badges'
import type { ReportDetail } from './types'

type Dialog = 'dismiss' | 'warn' | 'suspend' | 'escalate'

export function ReportDetailPage() {
  const { id = '' } = useParams()
  const { profile } = useAuth()
  const qc = useQueryClient()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [days, setDays] = useState('3')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const idem = useRef(newIdempotencyKey())

  const query = useQuery({ queryKey: ['report', id], queryFn: () => api<ReportDetail>('GET', `/reports/${encodeURIComponent(id)}`), refetchInterval: 30_000 })
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['report', id] }), qc.invalidateQueries({ queryKey: ['reports'] }), qc.invalidateQueries({ queryKey: ['audit'] }), qc.invalidateQueries({ queryKey: ['users'] })])

  if (query.isLoading) return <p role="status" className="text-muted">Loading report…</p>
  if (query.error instanceof ApiError && query.error.status === 404) {
    return <section><h1 className="mb-2 text-[24px] font-semibold">Not found</h1><p className="mb-4 text-muted">This report does not exist.</p><Link to="/reports" className="text-primary underline">Back to reports</Link></section>
  }
  if (query.error || !query.data) return <section role="alert"><p className="mb-2 text-destructive">{errorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></section>

  const r = query.data
  const role = profile?.role ?? 'moderator'
  const maxDays = role === 'superadmin' ? 90 : role === 'moderator' ? 30 : 7
  const dayOptions = [1, 3, 7, 14, 30, 90].filter((d) => d <= maxDays)
  const isOpen = r.status !== 'resolved'
  const lockedByOther = isOpen && !!r.assignee && !r.mine && role !== 'superadmin'

  async function act(type: string, v?: ConfirmValues, extra: Record<string, unknown> = {}) {
    try { await api('POST', `/reports/${encodeURIComponent(id)}/actions`, { type, ...v, ...extra }, { idempotencyKey: idem.current }) }
    catch (e) { if (e instanceof ApiError && e.status === 409) await refresh(); throw e } // show what the other reviewer did
    setDialog(null); await refresh()
  }
  async function assign() { setBusy(true); setError(null); try { await act('assign') } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) } }
  const open = (d: Dialog) => { idem.current = newIdempotencyKey(); setDialog(d) }
  const btn = 'inline-flex h-9 items-center gap-1 rounded-control border border-border px-3 hover:bg-background disabled:opacity-60'

  return (
    <section className="space-y-4">
      <Link to="/reports" className="inline-flex items-center gap-1 text-muted hover:text-foreground"><ArrowLeft size={16} aria-hidden /> Reports</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold">{r.category}</h1>
          <p className="text-muted">{r.id}, filed {formatDateTimeIST(r.created_at)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-4"><SeverityBadge severity={r.severity} /><ReportStatus r={r} /><SlaTimer createdAt={r.created_at} dueAt={r.due_at} resolvedAt={r.resolved_at} /><span className="text-muted">Act within {r.sla_hours} hours</span></div>
        </div>
        {isOpen && !lockedByOther && (
          <div className="flex flex-wrap gap-2">
            {!r.mine && <button disabled={busy} onClick={() => void assign()} className={btn}><UserCheck size={16} aria-hidden /> Assign to me</button>}
            <button onClick={() => open('warn')} className={btn}><Flag size={16} aria-hidden /> Warn user</button>
            {r.reported.status !== 'banned' && <button onClick={() => open('suspend')} className={btn}><Pause size={16} aria-hidden /> Suspend user</button>}
            {role !== 'superadmin' && r.status !== 'escalated' && <button onClick={() => open('escalate')} className={btn}><ArrowUpRight size={16} aria-hidden /> Escalate</button>}
            <button onClick={() => open('dismiss')} className={btn}><X size={16} aria-hidden /> Dismiss</button>
          </div>
        )}
      </div>

      {error && <p role="alert" className="rounded-control border border-destructive p-3 text-destructive">{error}</p>}
      {!isOpen && <p role="status" className="rounded-control border border-border bg-card p-3">This report was resolved ({r.resolution}){r.assignee ? ` by ${r.assignee.name}` : ''}. No further action is needed.</p>}
      {lockedByOther && <p role="status" className="rounded-control border border-warning bg-card p-3 text-warning">{r.assignee!.name} is handling this report, so you cannot act on it.</p>}
      {r.status === 'escalated' && <p role="status" className="rounded-control border border-border bg-card p-3">Escalated for a senior review.</p>}

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          <section className="rounded-card border border-border bg-card p-4">
            <h2 className="mb-1 text-[16px] font-semibold">Reported messages</h2>
            <p className="mb-3 text-[12px] text-muted">Only the reported message and the lines around it are shown, not the full chat.</p>
            <ol className="space-y-2">
              {r.messages.map((m) => (
                <li key={m.id} className={`rounded-control border p-3 ${m.flagged ? 'border-destructive' : 'border-border'}`}>
                  <p className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted"><span>{m.sender_name} ({m.sender === 'reported' ? 'reported user' : 'reporter'})</span><span>{formatDateTimeIST(m.at)}</span></p>
                  {/* Member text is always shown as plain text, never as HTML */}
                  <p className={m.flagged ? 'mt-1 font-medium' : 'mt-1 text-muted'}>{m.text}</p>
                  {m.flagged && <p className="mt-1"><StatusBadge tone="destructive">Reported message</StatusBadge></p>}
                  {!m.flagged && <p className="mt-1 text-[12px] text-muted">Context</p>}
                </li>
              ))}
            </ol>
            {r.photo && <div className="mt-4"><p className="mb-2 font-medium">Reported photo</p><PhotoTile userId={r.photo.user_id} id={r.photo.media_id} label="Reported photo" moderation="approved" /></div>}
          </section>
          <section className="rounded-card border border-border bg-card p-4">
            <h2 className="mb-1 text-[16px] font-semibold">What the reporter said</h2>
            <p>{r.note}</p>
            <p className="mt-2 text-[12px] text-muted">Reported by {r.reporter.name} ({r.reporter.id})</p>
          </section>
        </div>
        <section className="h-fit rounded-card border border-border bg-card p-4">
          <h2 className="mb-3 text-[16px] font-semibold">Reported user</h2>
          <p className="font-medium">{r.reported.name}</p>
          <p className="mb-3 text-muted">{r.reported.id}{r.reported.tenant ? `, ${r.reported.tenant.name}` : ''}</p>
          <div className="mb-3 flex flex-wrap items-center gap-4"><UserStatusBadge status={r.reported.status} /><VerificationBadge value={r.reported.verification} /></div>
          <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1"><dt className="text-muted">Warnings</dt><dd>{r.reported.warnings}</dd><dt className="text-muted">Other reports</dt><dd>{r.reported.prior_reports}</dd></dl>
          <Link to={`/users/${r.reported.id}`} className="text-primary underline">Open user profile</Link>
        </section>
      </div>

      {dialog === 'dismiss' && <ConfirmDialog title="Dismiss this report" description="Closes the report with no action against the user." confirmLabel="Dismiss report" onClose={() => setDialog(null)} onConfirm={(v) => act('dismiss', v)} />}
      {dialog === 'warn' && <ConfirmDialog title={`Warn ${r.reported.name}`} description="Sends a warning to the user and closes this report." confirmLabel="Warn and close" onClose={() => setDialog(null)} onConfirm={(v) => act('warn', v)} />}
      {dialog === 'suspend' && (
        <ConfirmDialog title={`Suspend ${r.reported.name}`} description={`The user cannot use the app until the suspension ends, and this report is closed. ${ROLE_LABEL[role]} can suspend for up to ${maxDays} days.`} confirmLabel="Suspend and close" destructive onClose={() => setDialog(null)} onConfirm={(v) => act('suspend', v, { days: Number(days) })}>
          <Field id="rs-days" label="Length"><select id="rs-days" value={days} onChange={(e) => setDays(e.target.value)} className={inputCls}>{dayOptions.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}</select></Field>
        </ConfirmDialog>
      )}
      {dialog === 'escalate' && <ConfirmDialog title="Escalate this report" description="Passes it to a more senior reviewer. Say what you need them to decide." confirmLabel="Escalate" onClose={() => setDialog(null)} onConfirm={(v) => act('escalate', v)} />}
    </section>
  )
}
