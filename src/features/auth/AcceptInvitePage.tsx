import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { api } from '@/lib/api-client'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { ROLE_LABEL, type Role } from '@/lib/permissions'
import { Field, inputCls, primaryBtn, secondaryBtn } from '@/components/Field'
import { AuthCard, FormError } from './AuthCard'
import { newPasswordSchema, type NewPasswordForm } from './passwordSchema'

interface InviteInfo { name: string; email: string; role: Role; tenant: { name: string } | null }
interface Enrolment { enrolment_token: string; secret: string; otpauth_uri: string }

/** Invite link (single use, 24 hours) -> set password -> enrol authenticator -> save recovery codes. */
export function AcceptInvitePage() {
  const { token = '' } = useParams()
  const invite = useQuery({ queryKey: ['invite', token], queryFn: () => api<InviteInfo>('GET', `/auth/invite/${encodeURIComponent(token)}`), retry: false })
  const [enrol, setEnrol] = useState<Enrolment | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)

  if (invite.isLoading) return <AuthCard title="Accept invitation"><p role="status" className="text-muted">Checking your link…</p></AuthCard>
  if (invite.isError || !invite.data) {
    return (
      <AuthCard title="Invitation not valid">
        <p className="mb-4 text-muted">This link is invalid, already used, or has expired. Ask a SuperAdmin to send you a new invitation.</p>
        <Link to="/login" className="text-primary underline">Go to sign in</Link>
      </AuthCard>
    )
  }
  if (codes) return <RecoveryCodes codes={codes} />
  if (enrol) return <EnrolTotp enrol={enrol} email={invite.data.email} onDone={setCodes} />
  return <SetPassword token={token} info={invite.data} onNext={setEnrol} />
}

function SetPassword({ token, info, onNext }: { token: string; info: InviteInfo; onNext: (e: Enrolment) => void }) {
  const form = useForm<NewPasswordForm>({ resolver: zodResolver(newPasswordSchema) })
  const [error, setError] = useState<string | null>(null)
  async function submit(v: NewPasswordForm) {
    setError(null)
    try { onNext(await api<Enrolment>('POST', '/auth/invite/accept', { token, password: v.password })) }
    catch (e) {
      const f = fieldErrors(e)
      if (f.password) form.setError('password', { message: f.password }); else setError(errorMessage(e))
    }
  }
  const { errors, isSubmitting } = form.formState
  return (
    <AuthCard title={`Welcome, ${info.name}`} subtitle="Step 1 of 3: choose a password">
      <p className="mb-4 text-muted">You were invited as <strong className="text-foreground">{ROLE_LABEL[info.role]}</strong>{info.tenant ? ` for ${info.tenant.name}` : ''}. Account: {info.email}</p>
      {error && <FormError>{error}</FormError>}
      <form onSubmit={form.handleSubmit(submit)} noValidate className="space-y-4">
        <Field id="pw" label="Password" error={errors.password?.message} hint="At least 12 characters.">
          <input id="pw" type="password" autoComplete="new-password" className={inputCls} {...form.register('password')} />
        </Field>
        <Field id="pw2" label="Confirm password" error={errors.confirm?.message}>
          <input id="pw2" type="password" autoComplete="new-password" className={inputCls} {...form.register('confirm')} />
        </Field>
        <button disabled={isSubmitting} className={`${primaryBtn} w-full`}>{isSubmitting ? 'Saving…' : 'Continue'}</button>
      </form>
    </AuthCard>
  )
}

function EnrolTotp({ enrol, email, onDone }: { enrol: Enrolment; email: string; onDone: (codes: string[]) => void }) {
  const [qr, setQr] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  useEffect(() => { void QRCode.toDataURL(enrol.otpauth_uri, { margin: 1, width: 200 }).then(setQr) }, [enrol.otpauth_uri])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!/^\d{6}$/.test(code)) { setError('Enter the 6-digit code'); return }
    setPending(true); setError(null)
    try { const r = await api<{ recovery_codes: string[] }>('POST', '/auth/mfa/enrol', { enrolment_token: enrol.enrolment_token, code }); onDone(r.recovery_codes) }
    catch (err) { setError(fieldErrors(err).code ?? errorMessage(err)) }
    finally { setPending(false) }
  }
  return (
    <AuthCard title="Set up your authenticator" subtitle="Step 2 of 3: scan the code">
      <p className="mb-3 text-muted">Open an authenticator app (such as Google Authenticator), add an account for {email} and scan this code.</p>
      <div className="mb-3 grid place-items-center">{qr ? <img src={qr} width={200} height={200} alt="Authenticator setup QR code" className="rounded-control bg-white" /> : <p role="status" className="text-muted">Preparing code…</p>}</div>
      <p className="mb-4 text-[12px] text-muted">Cannot scan? Enter this key by hand: <code className="break-all text-foreground">{enrol.secret.match(/.{1,4}/g)?.join(' ')}</code></p>
      {error && <FormError>{error}</FormError>}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id="totp" label="6-digit code from the app">
          <input id="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} className={`${inputCls} tracking-[0.4em]`} />
        </Field>
        <button disabled={pending} className={`${primaryBtn} w-full`}>{pending ? 'Checking…' : 'Verify and continue'}</button>
      </form>
    </AuthCard>
  )
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  return (
    <AuthCard title="Save your recovery codes" subtitle="Step 3 of 3">
      <p className="mb-3 text-muted">Each code works once if you lose your authenticator. They are shown only now, so store them somewhere safe.</p>
      <ul className="mb-3 grid grid-cols-2 gap-2 rounded-control border border-border p-3 font-mono text-[14px]">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <button onClick={() => void navigator.clipboard.writeText(codes.join('\n')).then(() => setCopied(true))} className={`${secondaryBtn} mb-4 w-full`}>{copied ? 'Copied' : 'Copy codes'}</button>
      <label className="mb-4 flex items-start gap-2"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-1" /> I have saved these codes</label>
      {saved ? <Link to="/login" className={`${primaryBtn} grid w-full place-items-center`}>Continue to sign in</Link> : <button disabled className={`${primaryBtn} w-full`}>Continue to sign in</button>}
    </AuthCard>
  )
}
