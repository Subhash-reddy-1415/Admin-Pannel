import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { Field, inputCls } from './Field'

export interface ConfirmValues { reason: string; totp: string }

/** Every destructive action needs a reason and a confirmation. Sensitive ones also need a fresh authenticator code. */
export function ConfirmDialog({ title, description, confirmLabel, destructive, requireTotp, reasonOptional, hideReason, reasonLabel, reasonHint, onConfirm, onClose, children }: {
  title: string
  description?: string
  confirmLabel: string
  destructive?: boolean
  requireTotp?: boolean
  /** For non-destructive steps such as approving: the note is welcome but not required. */
  reasonOptional?: boolean
  /** For personal actions on your own account, where explaining yourself makes no sense. */
  hideReason?: boolean
  /** Rename the text box, for example "Message to the complainant". */
  reasonLabel?: string
  reasonHint?: string
  onConfirm: (v: ConfirmValues) => Promise<unknown>
  onClose: () => void
  /** Extra fields. Pass a function to show server field errors next to them. */
  children?: ReactNode | ((errors: Record<string, string>) => ReactNode)
}) {
  const [reason, setReason] = useState('')
  const [totp, setTotp] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string, string>>({})
  const first = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !pending) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, pending])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const local: Record<string, string> = {}
    if (!hideReason && !reasonOptional && reason.trim().length < 5) local.reason = 'Enter a reason (at least 5 characters)'
    if (requireTotp && !/^\d{6}$/.test(totp)) local.totp = 'Enter the 6-digit code'
    setFields(local); setError(null)
    if (Object.keys(local).length) return
    setPending(true)
    try { await onConfirm({ reason: reason.trim(), totp }) }
    catch (err) {
      const f = fieldErrors(err)
      setFields(f)
      if (Object.keys(f).length === 0) setError(errorMessage(err))
    } finally { setPending(false) }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="dlg-title" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <form onSubmit={submit} noValidate className="max-h-full w-full max-w-md space-y-4 overflow-y-auto rounded-card border border-border bg-card p-6">
        <div>
          <h2 id="dlg-title" className="text-[20px] font-semibold">{title}</h2>
          {description && <p className="mt-1 text-muted">{description}</p>}
        </div>
        {typeof children === 'function' ? children(fields) : children}
        {!hideReason && <Field id="dlg-reason" label={reasonLabel ? (reasonOptional ? `${reasonLabel} (optional)` : reasonLabel) : reasonOptional ? 'Note (optional)' : 'Reason'} error={fields.reason} hint={reasonHint ?? 'Saved in the audit log.'}>
          <textarea id="dlg-reason" ref={first} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={`${inputCls} h-auto py-2`} />
        </Field>}
        {requireTotp && (
          <Field id="dlg-totp" label="Authenticator code" error={fields.totp} hint="Enter a fresh 6-digit code to confirm it is you.">
            <input id="dlg-totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value)} className={`${inputCls} tracking-[0.4em]`} />
          </Field>
        )}
        {error && <p role="alert" className="flex items-start gap-2 text-destructive"><AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden /> {error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={pending} className="h-10 rounded-control border border-border px-4 disabled:opacity-60">Cancel</button>
          <button disabled={pending} className={`h-10 rounded-control px-4 font-medium disabled:opacity-60 ${destructive ? 'bg-destructive text-background' : 'bg-primary text-primary-foreground'}`}>
            {pending ? 'Working…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
