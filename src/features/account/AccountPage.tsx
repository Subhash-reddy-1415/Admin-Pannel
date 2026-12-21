import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, KeyRound, Laptop, LogOut, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateTimeIST } from '@/lib/format'
import { ROLE_LABEL } from '@/lib/permissions'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { useAuth } from '@/features/auth/AuthProvider'
import { NewCodesDialog, PasswordDialog, ReplaceAuthenticatorDialog } from './AccountDialogs'
import type { AccountData, SessionRow } from './types'

type Dialog = 'password' | 'codes' | 'authenticator' | 'others' | { revoke: SessionRow }

export function AccountPage() {
  const qc = useQueryClient()
  const { profile } = useAuth()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const query = useQuery({ queryKey: ['account'], queryFn: () => api<AccountData>('GET', '/account'), refetchInterval: 30_000 })
  const refresh = async () => { await Promise.all(['account', 'audit'].map((k) => qc.invalidateQueries({ queryKey: [k] }))) }
  const done = async (msg: string) => { setDialog(null); setNotice(msg); await refresh() }
  const btn = 'inline-flex h-9 items-center gap-1 rounded-control border border-border px-3 hover:bg-background'

  if (query.isLoading) return <p role="status" className="text-muted">Loading…</p>
  if (query.error || !query.data) return <section role="alert"><p className="mb-2 text-destructive">{errorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></section>
  const a = query.data
  const others = a.sessions.filter((s) => !s.current)

  return (
    <section className="space-y-4">
      <PageHeader title="My account" description="Your sign-in details. Only you can change your password and authenticator. A SuperAdmin changes your name, email and role." />
      {notice && <p role="status" className="flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-3 text-[16px] font-semibold">Profile</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
            <dt className="text-muted">Name</dt><dd>{a.profile.name}</dd>
            <dt className="text-muted">Email</dt><dd>{profile?.email}</dd>
            <dt className="text-muted">Role</dt><dd>{ROLE_LABEL[a.profile.role]}</dd>
            {a.profile.tenant && <><dt className="text-muted">Tenant</dt><dd>{a.profile.tenant.name}</dd></>}
          </dl>
        </section>
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-3 text-[16px] font-semibold">Password</h2>
          <p className="mb-3 text-muted">Last changed {formatDateTimeIST(a.password.changed_at)}. Use at least 12 characters.</p>
          <button onClick={() => setDialog('password')} className={btn}><KeyRound size={16} aria-hidden /> Change password</button>
        </section>
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-3 flex items-center gap-2 text-[16px] font-semibold"><ShieldCheck size={16} aria-hidden /> Authenticator</h2>
          <p className="mb-1 flex items-center gap-2"><StatusBadge tone="success">On</StatusBadge> set up {formatDateTimeIST(a.two_fa.enrolled_at)}</p>
          <p className="mb-3 text-muted">{a.two_fa.recovery_codes_left} recovery codes left.</p>
          <div className="flex flex-wrap gap-2"><button onClick={() => setDialog('authenticator')} className={btn}>Replace authenticator</button><button onClick={() => setDialog('codes')} className={btn}>New recovery codes</button></div>
          <p className="mt-3 text-[12px] text-muted">Lost your authenticator and your recovery codes? Resetting a password never removes it. Ask another SuperAdmin to reset it for you.</p>
        </section>
        <section className="rounded-card border border-border bg-card p-4">
          <h2 className="mb-3 text-[16px] font-semibold">Sign-in rules</h2>
          <ul className="list-inside list-disc text-muted"><li>You are signed out after 15 minutes of no activity.</li><li>A sign-in lasts 8 hours at most.</li><li>Sensitive actions ask for a fresh authenticator code.</li></ul>
        </section>
      </div>

      <section className="rounded-card border border-border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-[16px] font-semibold">Where you are signed in</h2>{others.length > 0 && <button onClick={() => setDialog('others')} className={btn}><LogOut size={16} aria-hidden /> Sign out everywhere else</button>}</div>
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left"><thead className="text-[12px] text-muted"><tr><th className="py-2">Device</th><th>IP address</th><th>Signed in</th><th>Last active</th><th /></tr></thead>
          <tbody>{a.sessions.map((s) => (
            <tr key={s.id} className="h-11 border-t border-border">
              <td><span className="inline-flex items-center gap-2"><Laptop size={14} aria-hidden /> {s.device}{s.current && <StatusBadge tone="success">This device</StatusBadge>}</span></td>
              <td>{s.ip}</td><td>{formatDateTimeIST(s.created_at)}</td><td>{formatDateTimeIST(s.last_active_at)}</td>
              <td className="text-right">{!s.current && <button onClick={() => setDialog({ revoke: s })} className="inline-flex h-8 items-center rounded-control border border-border px-2 text-[12px] text-destructive hover:bg-background">Sign out</button>}</td>
            </tr>))}</tbody></table></div>
        <p className="mt-2 text-[12px] text-muted">Do not recognise one? Sign it out and change your password.</p>
      </section>

      {dialog === 'password' && <PasswordDialog onClose={() => setDialog(null)} onDone={done} />}
      {dialog === 'codes' && <NewCodesDialog onClose={() => setDialog(null)} onDone={done} />}
      {dialog === 'authenticator' && <ReplaceAuthenticatorDialog onClose={() => setDialog(null)} onDone={done} />}
      {dialog === 'others' && <ConfirmDialog title="Sign out everywhere else" hideReason confirmLabel="Sign out" destructive description={`${others.length} other ${others.length === 1 ? 'device is' : 'devices are'} signed out straight away. This device stays signed in.`} onClose={() => setDialog(null)} onConfirm={async () => { await api('POST', '/account/sessions/revoke-others', {}); await done('Signed out of every other device.') }} />}
      {dialog && typeof dialog === 'object' && 'revoke' in dialog && <ConfirmDialog title={`Sign out ${dialog.revoke.device}`} hideReason confirmLabel="Sign out" destructive description="That device is signed out straight away." onClose={() => setDialog(null)} onConfirm={async () => { await api('DELETE', `/account/sessions/${dialog.revoke.id}`); await done(`Signed out ${dialog.revoke.device}.`) }} />}
    </section>
  )
}
