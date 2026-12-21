import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, BadgeCheck, Ban, Eye, FileText, Flag, LogOut, Pause, ShieldAlert, Trash2 } from 'lucide-react'
import { api, ApiError, newIdempotencyKey } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateIST, formatDateTimeIST, formatINR } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'
import { ConfirmDialog, type ConfirmValues } from '@/components/ConfirmDialog'
import { Field, inputCls } from '@/components/Field'
import { StatusBadge } from '@/components/StatusBadge'
import { useAuth } from '@/features/auth/AuthProvider'
import { PlanBadge, UserStatusBadge, VerificationBadge, type UserStatus, type Verification } from './badges'
import { PaymentStatusBadge } from '@/features/billing/badges'
import { DocumentViewer, PhotoTile } from './Media'

type Facts = Record<string, string>
interface UserDetail {
  id: string; name: string; age: number; gender: string; city: string; status: UserStatus; suspended_until: string | null; plan: 'free' | 'premium'
  verification: Verification; completion: number; last_active: string; joined: string; warnings: number; tenant: { name: string } | null
  contact: { phone: string; email: string }
  profile: Facts; family: Facts; horoscope: Facts; preferences: Facts
  photos: { id: string; label: string; moderation: string }[]
  bio: { text: string; moderation: 'pending' | 'approved' | 'rejected' }
  documents: { id: string; kind: string; status: Verification; uploaded_at: string }[]
  reports: { id: string; category: string; severity: 'Low' | 'Medium' | 'High'; status: string; created_at: string }[]
  payments?: { id: string; plan: string; amount: number; status: string; created_at: string }[]
  history: { id: string; at: string; actor: string; action: string; reason: string }[]
}
type Dialog = 'verify' | 'warn' | 'suspend' | 'ban' | 'recommend' | 'logout' | 'delete' | 'reveal'

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-card border border-border bg-card p-4"><h2 className="mb-3 text-[16px] font-semibold">{title}</h2>{children}</section>
)
const FactList = ({ facts }: { facts: Facts }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">{Object.entries(facts).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>
)

export function UserDetailPage() {
  const { id = '' } = useParams()
  const { can, profile } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [days, setDays] = useState('7')
  const [doc, setDoc] = useState<{ id: string; title: string } | null>(null)
  const [revealed, setRevealed] = useState<{ phone: string; email: string } | null>(null)
  const idem = useRef(newIdempotencyKey())

  const query = useQuery({ queryKey: ['user', id], queryFn: () => api<UserDetail>('GET', `/users/${encodeURIComponent(id)}`) })
  useEffect(() => { if (!revealed) return; const t = setTimeout(() => setRevealed(null), 60_000); return () => clearTimeout(t) }, [revealed]) // revealed contact hides itself after a minute

  if (query.isLoading) return <p role="status" className="text-muted">Loading user…</p>
  if (query.error instanceof ApiError && query.error.status === 404) {
    return <section><h1 className="mb-2 text-[24px] font-semibold">Not found</h1><p className="mb-4 text-muted">This user does not exist.</p><Link to="/users" className="text-primary underline">Back to users</Link></section>
  }
  if (query.error || !query.data) {
    return <section role="alert"><p className="mb-2 text-destructive">{errorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></section>
  }

  const u = query.data
  const role = profile?.role ?? 'moderator'
  const maxDays = role === 'superadmin' ? 90 : role === 'moderator' ? 30 : 7
  const dayOptions = [1, 3, 7, 14, 30, 90].filter((d) => d <= maxDays)
  const tab = params.get('tab') ?? 'overview'
  const tabs = [['overview', 'Overview'], ['media', 'Photos and documents'], ['reports', `Reports (${u.reports.length})`], ...(u.payments ? [['payments', 'Payments']] : []), ['history', 'History']] as [string, string][]

  const open = (d: Dialog) => { idem.current = newIdempotencyKey(); setDialog(d) }
  async function act(type: string, v: ConfirmValues, extra: Record<string, unknown> = {}) {
    await api('POST', `/users/${encodeURIComponent(id)}/actions`, { type, ...v, ...extra }, { idempotencyKey: idem.current })
    setDialog(null)
    await Promise.all([qc.invalidateQueries({ queryKey: ['user', id] }), qc.invalidateQueries({ queryKey: ['users'] }), qc.invalidateQueries({ queryKey: ['audit'] })])
  }
  const btn = 'inline-flex h-9 items-center gap-1 rounded-control border border-border px-3 hover:bg-background'

  return (
    <section className="space-y-4">
      <Link to="/users" className="inline-flex items-center gap-1 text-muted hover:text-foreground"><ArrowLeft size={16} aria-hidden /> Users</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold">{u.name}</h1>
          <p className="text-muted">{u.id}, {u.age}, {u.gender}, {u.city}{u.tenant ? `, ${u.tenant.name}` : ''}</p>
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <UserStatusBadge status={u.status} /><PlanBadge plan={u.plan} /><VerificationBadge value={u.verification} />
            {u.warnings > 0 && <StatusBadge tone="warning">{`${u.warnings} warning${u.warnings > 1 ? 's' : ''}`}</StatusBadge>}
          </div>
          {u.status === 'suspended' && u.suspended_until && <p className="mt-2 text-warning">Suspended until {formatDateIST(u.suspended_until)}.</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {can('verification.review') && u.verification !== 'verified' && <button className={btn} onClick={() => open('verify')}><BadgeCheck size={16} aria-hidden /> Verify</button>}
          {can('reports.handle') && <button className={btn} onClick={() => open('warn')}><Flag size={16} aria-hidden /> Warn</button>}
          {can('users.suspend') && u.status !== 'banned' && <button className={btn} onClick={() => open('suspend')}><Pause size={16} aria-hidden /> Suspend</button>}
          {can('users.ban') && u.status !== 'banned' && <button className={`${btn} text-destructive`} onClick={() => open('ban')}><Ban size={16} aria-hidden /> Ban</button>}
          {!can('users.ban') && can('users.ban.recommend') && <button className={btn} onClick={() => open('recommend')}><ShieldAlert size={16} aria-hidden /> Recommend ban</button>}
          {can('users.edit') && <button className={btn} onClick={() => open('logout')}><LogOut size={16} aria-hidden /> Force logout</button>}
          {can('users.edit') && <button className={`${btn} text-destructive`} onClick={() => open('delete')}><Trash2 size={16} aria-hidden /> Delete</button>}
        </div>
      </div>

      <div role="tablist" aria-label="User sections" className="flex flex-wrap gap-1 border-b border-border">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setParams({ tab: key }, { replace: true })}
            className={`h-10 px-4 ${tab === key ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted hover:text-foreground'}`}>{label}</button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Contact">
            <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
              <dt className="text-muted">Phone</dt><dd>{revealed?.phone ?? u.contact.phone}</dd>
              <dt className="text-muted">Email</dt><dd>{revealed?.email ?? u.contact.email}</dd>
            </dl>
            {revealed ? <p className="text-[12px] text-muted">Visible for one minute. This reveal was logged.</p>
              : can('users.reveal') ? <button className={btn} onClick={() => open('reveal')}><Eye size={16} aria-hidden /> Reveal contact details</button>
              : <p className="text-[12px] text-muted">Contact details stay masked for your role.</p>}
          </Card>
          <Card title="Profile"><FactList facts={{ ...u.profile, 'Profile complete': `${u.completion}%`, Joined: formatDateIST(u.joined), 'Last active': formatDateTimeIST(u.last_active) }} /></Card>
          <Card title="About me">
            {/* Member text is always shown as plain text, never as HTML */}
            <p className="mb-2">{u.bio.text}</p>
            {u.bio.moderation === 'pending' ? <StatusBadge tone="warning">Waiting for review</StatusBadge> : u.bio.moderation === 'rejected' ? <StatusBadge tone="destructive">Removed</StatusBadge> : <StatusBadge tone="success">Approved</StatusBadge>}
          </Card>
          <Card title="Family"><FactList facts={u.family} /></Card>
          <Card title="Horoscope"><FactList facts={u.horoscope} /></Card>
          <Card title="Partner preferences"><FactList facts={u.preferences} /></Card>
        </div>
      )}

      {tab === 'media' && (
        <div className="space-y-4">
          <Card title="Photos">
            <p className="mb-3 text-muted">Photos stay hidden until you open them.</p>
            <div className="flex flex-wrap gap-4">{u.photos.map((p) => <PhotoTile key={p.id} userId={u.id} {...p} />)}</div>
          </Card>
          <Card title="Documents">
            {u.documents.length === 0 ? <p className="text-muted">No documents uploaded.</p> : (
              <ul className="divide-y divide-border">{u.documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span className="flex items-center gap-3"><FileText size={16} aria-hidden /> {d.kind}, uploaded {formatDateIST(d.uploaded_at)} <VerificationBadge value={d.status} /></span>
                  <button className={btn} onClick={() => setDoc({ id: d.id, title: d.kind })}>Open document</button>
                </li>))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {tab === 'reports' && (
        <Card title="Reports against this user">
          {u.reports.length === 0 ? <p className="text-muted">No reports.</p> : (
            <table className="w-full text-left"><thead className="text-[12px] text-muted"><tr><th className="py-2">Report</th><th>Category</th><th>Severity</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>{u.reports.map((r) => (
                <tr key={r.id} className="h-11 border-t border-border"><td>{r.id}</td><td>{r.category}</td>
                  <td>{r.severity === 'High' ? <StatusBadge tone="destructive">High</StatusBadge> : r.severity === 'Medium' ? <StatusBadge tone="warning">Medium</StatusBadge> : <StatusBadge tone="neutral">Low</StatusBadge>}</td>
                  <td>{r.status}</td><td>{formatDateIST(r.created_at)}</td></tr>))}
              </tbody></table>
          )}
        </Card>
      )}

      {tab === 'payments' && u.payments && (
        <Card title="Payments">
          {u.payments.length === 0 ? <p className="text-muted">No payments.</p> : (
            <table className="w-full text-left"><thead className="text-[12px] text-muted"><tr><th className="py-2">Razorpay ID</th><th>Plan</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>{u.payments.map((p) => (
                <tr key={p.id} className="h-11 border-t border-border"><td>{p.id}</td><td>{p.plan}</td><td>{formatINR(p.amount)}</td>
                  <td><PaymentStatusBadge status={p.status} /></td><td>{formatDateIST(p.created_at)}</td></tr>))}
              </tbody></table>
          )}
        </Card>
      )}

      {tab === 'history' && (
        <Card title="Moderation history">
          {u.history.length === 0 ? <p className="text-muted">No staff actions on this user yet.</p> : (
            <ul className="divide-y divide-border">{u.history.map((h) => (
              <li key={h.id} className="py-2"><p><code>{h.action}</code> by {h.actor}</p>{h.reason && <p className="text-muted">{h.reason}</p>}<p className="text-[12px] text-muted">{formatDateTimeIST(h.at)}</p></li>))}
            </ul>
          )}
        </Card>
      )}

      {doc && <DocumentViewer userId={u.id} docId={doc.id} title={doc.title} onClose={() => setDoc(null)} />}

      {dialog === 'verify' && <ConfirmDialog title={`Verify ${u.name}`} description="Marks the profile as verified. The member sees the verified badge." confirmLabel="Verify profile" onClose={() => setDialog(null)} onConfirm={(v) => act('verify', v)} />}
      {dialog === 'warn' && <ConfirmDialog title={`Warn ${u.name}`} description="Sends a warning to the member and adds it to their record." confirmLabel="Send warning" onClose={() => setDialog(null)} onConfirm={(v) => act('warn', v)} />}
      {dialog === 'suspend' && (
        <ConfirmDialog title={`Suspend ${u.name}`} description={`The member cannot use the app until the suspension ends. ${ROLE_LABEL[role]} can suspend for up to ${maxDays} days.`} confirmLabel="Suspend user" destructive onClose={() => setDialog(null)} onConfirm={(v) => act('suspend', v, { days: Number(days) })}>
          <Field id="susp-days" label="Length"><select id="susp-days" value={days} onChange={(e) => setDays(e.target.value)} className={inputCls}>{dayOptions.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}</select></Field>
        </ConfirmDialog>
      )}
      {dialog === 'ban' && <ConfirmDialog title={`Ban ${u.name}`} description="A permanent ban ends access for good. Use only when the rules are clearly broken." confirmLabel="Ban permanently" destructive requireTotp onClose={() => setDialog(null)} onConfirm={(v) => act('ban', v)} />}
      {dialog === 'recommend' && <ConfirmDialog title={`Recommend a ban for ${u.name}`} description="A SuperAdmin decides on permanent bans. Explain why this user should be banned." confirmLabel="Send recommendation" onClose={() => setDialog(null)} onConfirm={(v) => act('recommend_ban', v)} />}
      {dialog === 'logout' && <ConfirmDialog title={`Force ${u.name} to sign out`} description="Ends all of their sessions on every device." confirmLabel="Force logout" destructive onClose={() => setDialog(null)} onConfirm={(v) => act('force_logout', v)} />}
      {dialog === 'delete' && <ConfirmDialog title={`Delete ${u.name}`} description="Removes the account. Payment records are kept for 7 years as the law requires." confirmLabel="Delete account" destructive requireTotp onClose={() => setDialog(null)} onConfirm={async (v) => { await act('delete', v); navigate('/users', { replace: true }) }} />}
      {dialog === 'reveal' && <ConfirmDialog title="Reveal contact details" description="Shows the full phone number and email for one minute. Your reason is saved in the audit log." confirmLabel="Reveal" onClose={() => setDialog(null)}
        onConfirm={async (v) => { setRevealed(await api<{ phone: string; email: string }>('POST', `/users/${encodeURIComponent(id)}/reveal`, v)); setDialog(null); await qc.invalidateQueries({ queryKey: ['audit'] }) }} />}
    </section>
  )
}
