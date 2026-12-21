import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { api, ApiError } from '@/lib/api-client'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls, primaryBtn, secondaryBtn } from '@/components/Field'

const invalid = (details: Record<string, string>) => new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', details) // shown next to the field by the dialog

export function PasswordDialog({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => Promise<void> }) {
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  return (
    <ConfirmDialog title="Change your password" hideReason requireTotp confirmLabel="Change password" onClose={onClose}
      description="Every other device you are signed in on will be signed out. Your authenticator stays as it is."
      onConfirm={async (v) => {
        const miss: Record<string, string> = {}
        if (!cur) miss.current_password = 'Enter your current password'
        if (next.length < 12) miss.new_password = 'Use at least 12 characters'
        else if (next !== again) miss.confirm = 'The passwords do not match'
        if (Object.keys(miss).length) throw invalid(miss)
        const r = await api<{ revoked_sessions: number }>('POST', '/account/password', { current_password: cur, new_password: next, totp: v.totp })
        await onDone(r.revoked_sessions ? `Password changed. ${r.revoked_sessions} other ${r.revoked_sessions === 1 ? 'device was' : 'devices were'} signed out.` : 'Password changed.')
      }}>
      {(e) => (
        <>
          <Field id="pw-cur" label="Current password" error={e.current_password}><input id="pw-cur" type="password" autoComplete="current-password" value={cur} onChange={(ev) => setCur(ev.target.value)} className={inputCls} /></Field>
          <Field id="pw-new" label="New password" error={e.new_password} hint="At least 12 characters."><input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(ev) => setNext(ev.target.value)} className={inputCls} /></Field>
          <Field id="pw-again" label="Confirm new password" error={e.confirm}><input id="pw-again" type="password" autoComplete="new-password" value={again} onChange={(ev) => setAgain(ev.target.value)} className={inputCls} /></Field>
        </>
      )}
    </ConfirmDialog>
  )
}

/** Fresh recovery codes. The old ones stop working. They are shown only once. */
export function NewCodesDialog({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => Promise<void> }) {
  const [codes, setCodes] = useState<string[] | null>(null)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  if (!codes) {
    return (
      <ConfirmDialog title="Create new recovery codes" hideReason requireTotp confirmLabel="Create codes" onClose={onClose}
        description="Your old recovery codes stop working as soon as you do this."
        onConfirm={async (v) => { const r = await api<{ recovery_codes: string[] }>('POST', '/account/recovery-codes', { totp: v.totp }); setCodes(r.recovery_codes) }} />
    )
  }
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="rc-h" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-card border border-border bg-card p-6">
        <h2 id="rc-h" className="mb-1 text-[20px] font-semibold">Save your new recovery codes</h2>
        <p className="mb-3 text-muted">Each code works once if you lose your authenticator. They are shown only now.</p>
        <ul className="mb-3 grid grid-cols-2 gap-2 rounded-control border border-border p-3 font-mono text-[14px]">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <button onClick={() => void navigator.clipboard.writeText(codes.join('\n')).then(() => setCopied(true))} className={`${secondaryBtn} mb-4 w-full`}>{copied ? 'Copied' : 'Copy codes'}</button>
        <label className="mb-4 flex items-start gap-2"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-1" /> I have saved these codes</label>
        <button disabled={!saved} onClick={() => void onDone('New recovery codes created. The old ones no longer work.')} className={`${primaryBtn} w-full`}>Done</button>
      </div>
    </div>
  )
}

/** Replace the authenticator: confirm it is you, scan the new code, then prove the new app works. */
export function ReplaceAuthenticatorDialog({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => Promise<void> }) {
  const [enrol, setEnrol] = useState<{ enrolment_token: string; secret: string; otpauth_uri: string } | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  useEffect(() => { if (enrol) void QRCode.toDataURL(enrol.otpauth_uri, { margin: 1, width: 200 }).then(setQr) }, [enrol])
  if (!enrol) {
    return (
      <ConfirmDialog title="Replace your authenticator" hideReason requireTotp confirmLabel="Continue" onClose={onClose}
        description="Use this when you get a new phone. Until you finish, your current authenticator keeps working."
        onConfirm={async (v) => { setEnrol(await api('POST', '/account/authenticator/start', { totp: v.totp })) }} />
    )
  }
  async function confirm(e: React.FormEvent) {
    e.preventDefault()
    if (!/^\d{6}$/.test(code)) { setError('Enter the 6-digit code'); return }
    setPending(true); setError(null)
    try { await api('POST', '/account/authenticator/confirm', { enrolment_token: enrol!.enrolment_token, code }); await onDone('Your authenticator was replaced. Use the new app from your next sign-in.') }
    catch (err) { setError(fieldErrors(err).code ?? errorMessage(err)) } finally { setPending(false) }
  }
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="ra-h" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <form onSubmit={confirm} noValidate className="w-full max-w-md space-y-4 rounded-card border border-border bg-card p-6">
        <h2 id="ra-h" className="text-[20px] font-semibold">Scan the new code</h2>
        <p className="text-muted">Add it to your new authenticator app, then enter the 6-digit code it shows.</p>
        <div className="grid place-items-center">{qr ? <img src={qr} width={200} height={200} alt="New authenticator QR code" className="rounded-control bg-white" /> : <p role="status" className="text-muted">Preparing code…</p>}</div>
        <p className="text-[12px] text-muted">Cannot scan? Enter this key by hand: <code className="break-all text-foreground">{enrol.secret.match(/.{1,4}/g)?.join(' ')}</code></p>
        <Field id="ra-code" label="6-digit code from the new app" error={error ?? undefined}><input id="ra-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(ev) => setCode(ev.target.value)} className={`${inputCls} tracking-[0.4em]`} /></Field>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} disabled={pending} className={secondaryBtn}>Cancel</button><button disabled={pending} className={primaryBtn}>{pending ? 'Checking…' : 'Replace authenticator'}</button></div>
      </form>
    </div>
  )
}
