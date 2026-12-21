import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarClock, CheckCircle2, Copy, Pencil, XCircle } from 'lucide-react'
import { api, ApiError, newIdempotencyKey } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateTimeIST } from '@/lib/format'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls } from '@/components/Field'
import { AnnouncementForm } from './AnnouncementForm'
import { AnnouncementStatus } from './badges'
import { MessagePreview } from './MessagePreview'
import { audienceText, type AnnouncementDetail } from './types'

type Dialog = 'edit' | 'schedule' | 'cancel'
const tomorrowTenIST = () => `${new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}T10:00`

export function AnnouncementDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [when, setWhen] = useState(tomorrowTenIST())
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const idem = useRef(newIdempotencyKey())
  const query = useQuery({ queryKey: ['announcement', id], queryFn: () => api<AnnouncementDetail>('GET', `/announcements/${encodeURIComponent(id)}`), refetchInterval: 30_000 })
  const refresh = async () => { await Promise.all(['announcement', 'announcements', 'audit'].map((k) => qc.invalidateQueries({ queryKey: k === 'announcement' ? ['announcement', id] : [k] }))) }

  if (query.isLoading) return <p role="status" className="text-muted">Loading…</p>
  if (query.error instanceof ApiError && query.error.status === 404) return <section><h1 className="mb-2 text-[24px] font-semibold">Not found</h1><p className="mb-4 text-muted">This announcement does not exist.</p><Link to="/announcements" className="text-primary underline">Back to announcements</Link></section>
  if (query.error || !query.data) return <section role="alert"><p className="mb-2 text-destructive">{errorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></section>

  const a = query.data
  const e = a.estimate
  const btn = 'inline-flex h-9 items-center gap-1 rounded-control border border-border px-3 hover:bg-background'

  async function duplicate() {
    setError(null)
    try { const copy = await api<{ id: string }>('POST', `/announcements/${id}/duplicate`, {}, { idempotencyKey: newIdempotencyKey() }); await refresh(); navigate(`/announcements/${copy.id}`) } catch (x) { setError(errorMessage(x)) }
  }
  async function act(path: string, body: Record<string, unknown>, msg: string) {
    try { await api('POST', path, body, { idempotencyKey: idem.current }) }
    catch (x) { if (x instanceof ApiError && x.status === 409) await refresh(); throw x } // show what happened meanwhile
    setDialog(null); setNotice(msg); await refresh()
  }
  const start = (d: Dialog) => { idem.current = newIdempotencyKey(); setDialog(d) }

  return (
    <section className="space-y-4">
      <Link to="/announcements" className="inline-flex items-center gap-1 text-muted hover:text-foreground"><ArrowLeft size={16} aria-hidden /> Announcements</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold">{a.title}</h1>
          <p className="text-muted">{a.id}, created {formatDateTimeIST(a.created_at)} by {a.created_by}</p>
          <div className="mt-2 flex flex-wrap items-center gap-4"><AnnouncementStatus status={a.status} />{a.scheduled_at && a.status === 'scheduled' && <span>Goes out {formatDateTimeIST(a.scheduled_at)}</span>}{a.sent_at && <span>Sent {formatDateTimeIST(a.sent_at)}</span>}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {a.status === 'draft' && <button onClick={() => start('edit')} className={btn}><Pencil size={16} aria-hidden /> Edit</button>}
          {a.status === 'draft' && <button onClick={() => { setWhen(tomorrowTenIST()); start('schedule') }} className="inline-flex h-9 items-center gap-1 rounded-control bg-primary px-3 font-medium text-primary-foreground"><CalendarClock size={16} aria-hidden /> Schedule</button>}
          {a.status === 'scheduled' && <button onClick={() => start('cancel')} className={`${btn} text-destructive`}><XCircle size={16} aria-hidden /> Cancel</button>}
          <button onClick={() => void duplicate()} className={btn}><Copy size={16} aria-hidden /> Duplicate</button>
        </div>
      </div>
      {notice && <p role="status" className="flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}
      {error && <p role="alert" className="rounded-control border border-destructive p-3 text-destructive">{error}</p>}
      {a.status === 'scheduled' && <p role="status" className="rounded-control border border-border bg-card p-3">Nothing has gone out yet. You can cancel until {formatDateTimeIST(a.scheduled_at!)}.</p>}

      <section className="rounded-card border border-border bg-card p-4"><h2 className="mb-3 text-[16px] font-semibold">Preview</h2><MessagePreview title={a.title} body={a.body} channels={a.channels} /></section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-2 text-[16px] font-semibold">Audience</h2>
          <p className="mb-2">{audienceText(a.audience)}</p>
          <p className="text-muted">About <strong className="text-foreground">{e.audience_total}</strong> active members match today.</p>
          <ul className="mt-2 space-y-1">
            {a.channels.includes('push') && <li>Push: {e.push.recipients} will get it, {e.push.skipped} skipped because they turned push off</li>}
            {a.channels.includes('email') && <li>Email: {e.email.recipients} will get it, {e.email.skipped} skipped because they turned email off</li>}
          </ul>
          <p className="mt-2 text-[12px] text-muted">Banned, suspended and deleted accounts never receive announcements.</p>
        </section>
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-2 text-[16px] font-semibold">Delivery</h2>
          {a.stats ? (
            <table className="w-full text-left"><thead className="text-[12px] text-muted"><tr><th className="py-1">Channel</th><th>Targeted</th><th>Skipped</th><th>Delivered</th><th>Failed</th></tr></thead>
              <tbody>{a.channels.map((c) => { const s = a.stats![c]; return <tr key={c} className="border-t border-border"><td className="py-1">{c === 'push' ? 'Push' : 'Email'}</td><td>{s.recipients + s.skipped}</td><td>{s.skipped}</td><td>{s.delivered}</td><td>{s.failed}</td></tr> })}</tbody></table>
          ) : <p className="text-muted">Nothing has been sent.</p>}
        </section>
      </div>
      <section className="rounded-card border border-border bg-card p-4"><h2 className="mb-3 text-[16px] font-semibold">Activity</h2>
        <ol className="space-y-3">{a.timeline.map((t, i) => <li key={i}><p>{t.text}</p><p className="text-[12px] text-muted">{t.actor}, {formatDateTimeIST(t.at)}</p></li>)}</ol></section>

      {dialog === 'edit' && <AnnouncementForm draft={a} onClose={() => setDialog(null)} onConflict={refresh} onSaved={async (msg) => { setDialog(null); setNotice(msg); await refresh() }} />}
      {dialog === 'schedule' && (
        <ConfirmDialog title="Schedule this announcement" confirmLabel="Schedule" reasonOptional onClose={() => setDialog(null)}
          description={`It will go to about ${e.push.recipients} members by push and ${e.email.recipients} by email, after their notification settings. Choose a time at least 10 minutes from now. You can cancel until then. Times are in IST.`}
          onConfirm={async (v) => {
            if (!when) throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', { send_at: 'Choose a date and time' })
            await act(`/announcements/${a.id}/schedule`, { send_at: new Date(`${when}:00+05:30`).toISOString(), reason: v.reason || undefined }, 'Scheduled. You can still cancel it until it goes out.')
          }}>
          {(f) => <Field id="an-when" label="Send at (IST)" error={f.send_at ?? f.audience}><input id="an-when" type="datetime-local" value={when} onChange={(ev) => setWhen(ev.target.value)} className={inputCls} /></Field>}
        </ConfirmDialog>
      )}
      {dialog === 'cancel' && <ConfirmDialog title="Cancel this announcement" destructive confirmLabel="Cancel announcement" description="Nothing will be sent. To send it later, duplicate it and schedule the copy." onClose={() => setDialog(null)} onConfirm={(v) => act(`/announcements/${a.id}/cancel`, { reason: v.reason }, 'Cancelled. Nothing will be sent.')} />}
    </section>
  )
}
