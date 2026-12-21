import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useParams } from 'react-router-dom'
import { api, USE_MOCK } from '@/lib/api-client'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { Field, inputCls, primaryBtn } from '@/components/Field'
import { AuthCard, FormError } from './AuthCard'
import { newPasswordSchema, type NewPasswordForm } from './passwordSchema'

const emailSchema = z.object({ email: z.string().min(1, 'Enter your email').email('Enter a valid email') })

export function ForgotPasswordPage() {
  const form = useForm<{ email: string }>({ resolver: zodResolver(emailSchema) })
  const [sent, setSent] = useState(false)
  const [devLink, setDevLink] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function submit(v: { email: string }) {
    setError(null)
    try { const r = await api<{ dev_reset_link?: string }>('POST', '/auth/password/forgot', v); setDevLink(r.dev_reset_link ?? null); setSent(true) }
    catch (e) { setError(errorMessage(e)) }
  }
  const { errors, isSubmitting } = form.formState
  if (sent) {
    return (
      <AuthCard title="Check your email">
        <p className="mb-3 text-muted">If an active staff account uses that email, a reset link is on its way. The link works once.</p>
        <p className="mb-4 text-muted">Resetting a password does not remove your authenticator. If you lost it, ask another SuperAdmin to reset it.</p>
        {USE_MOCK && devLink && <p className="mb-4 rounded-control border border-border p-3 text-[12px] text-muted">Demo mode: <a className="break-all text-primary underline" href={devLink}>{devLink}</a></p>}
        <Link to="/login" className="text-primary underline">Back to sign in</Link>
      </AuthCard>
    )
  }
  return (
    <AuthCard title="Forgot password" subtitle="We will email you a reset link">
      {error && <FormError>{error}</FormError>}
      <form onSubmit={form.handleSubmit(submit)} noValidate className="space-y-4">
        <Field id="email" label="Email" error={errors.email?.message}>
          <input id="email" type="email" autoComplete="username" className={inputCls} {...form.register('email')} />
        </Field>
        <button disabled={isSubmitting} className={`${primaryBtn} w-full`}>{isSubmitting ? 'Sending…' : 'Send reset link'}</button>
        <Link to="/login" className="block text-center text-muted underline">Back to sign in</Link>
      </form>
    </AuthCard>
  )
}

export function ResetPasswordPage() {
  const { token = '' } = useParams()
  const form = useForm<NewPasswordForm>({ resolver: zodResolver(newPasswordSchema) })
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(v: NewPasswordForm) {
    setError(null)
    try { await api('POST', '/auth/password/reset', { token, password: v.password }); setDone(true) }
    catch (e) {
      const f = fieldErrors(e)
      if (f.password) form.setError('password', { message: f.password }); else setError(errorMessage(e))
    }
  }
  const { errors, isSubmitting } = form.formState
  if (done) {
    return (
      <AuthCard title="Password changed">
        <p className="mb-4 text-muted">Sign in with your new password and your authenticator code.</p>
        <Link to="/login" className={`${primaryBtn} grid w-full place-items-center`}>Go to sign in</Link>
      </AuthCard>
    )
  }
  return (
    <AuthCard title="Choose a new password">
      {error && <FormError>{error}</FormError>}
      <form onSubmit={form.handleSubmit(submit)} noValidate className="space-y-4">
        <Field id="pw" label="New password" error={errors.password?.message} hint="At least 12 characters.">
          <input id="pw" type="password" autoComplete="new-password" className={inputCls} {...form.register('password')} />
        </Field>
        <Field id="pw2" label="Confirm new password" error={errors.confirm?.message}>
          <input id="pw2" type="password" autoComplete="new-password" className={inputCls} {...form.register('confirm')} />
        </Field>
        <button disabled={isSubmitting} className={`${primaryBtn} w-full`}>{isSubmitting ? 'Saving…' : 'Change password'}</button>
      </form>
    </AuthCard>
  )
}
