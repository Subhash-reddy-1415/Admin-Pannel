import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { AlertCircle, ShieldCheck } from 'lucide-react'
import { api, ApiError, USE_MOCK } from '@/lib/api-client'
import { homeRouteFor } from '@/lib/permissions'
import { useAuth, type AdminProfile } from './AuthProvider'
import { DEMO_TOTP } from '@/lib/demo'

const credentialsSchema = z.object({
  email: z.string().min(1, 'Enter your email').email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})
const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code') })
type Credentials = z.infer<typeof credentialsSchema>
type CodeForm = z.infer<typeof codeSchema>

// One generic message so accounts cannot be discovered
const GENERIC_ERROR = 'The email, password or code is incorrect.'

export function LoginPage() {
  const { status, profile, startSession } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const [mfaToken, setMfaToken] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const credsForm = useForm<Credentials>({ resolver: zodResolver(credentialsSchema) })
  const codeForm = useForm<CodeForm>({ resolver: zodResolver(codeSchema) })

  if (status === 'authenticated' && profile) return <Navigate to={from ?? homeRouteFor(profile.role)} replace />

  function describe(e: unknown): string {
    if (e instanceof ApiError && e.status === 429) {
      const mins = e.retryAfterSeconds ? Math.ceil(e.retryAfterSeconds / 60) : 15
      return `Too many attempts. Try again in ${mins} minutes.`
    }
    return GENERIC_ERROR
  }

  async function submitCredentials(v: Credentials) {
    setFormError(null)
    try {
      const r = await api<{ mfa_required: boolean; mfa_token: string }>('POST', '/auth/login', v)
      setMfaToken(r.mfa_token)
    } catch (e) { setFormError(describe(e)) }
  }

  async function submitCode(v: CodeForm) {
    setFormError(null)
    try {
      const p = await api<AdminProfile>('POST', '/auth/mfa/verify', { mfa_token: mfaToken, code: v.code })
      startSession(p)
    } catch (e) {
      setFormError(describe(e))
      codeForm.reset()
    }
  }

  const inputCls = 'h-11 w-full rounded-control border border-border bg-card px-3 text-foreground placeholder:text-muted'
  const errCls = 'mt-1 text-[12px] text-destructive'

  return (
    <main className="grid min-h-full place-items-center p-4">
      <div className="w-full max-w-sm rounded-card border border-border bg-card p-6">
        <div className="mb-6 flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-control bg-primary text-primary-foreground"><ShieldCheck size={18} aria-hidden /></span>
          <div>
            <h1 className="text-[20px] font-semibold leading-tight">Matrimony Admin</h1>
            <p className="text-[12px] text-muted">Staff sign-in</p>
          </div>
        </div>

        {formError && (
          <p role="alert" className="mb-4 flex items-start gap-2 rounded-control border border-destructive p-3 text-destructive">
            <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden /> {formError}
          </p>
        )}

        {!mfaToken ? (
          <form onSubmit={credsForm.handleSubmit(submitCredentials)} noValidate className="space-y-4">
            <div>
              <label htmlFor="email" className="mb-1 block font-medium">Email</label>
              <input id="email" type="email" autoComplete="username" className={inputCls} {...credsForm.register('email')} />
              {credsForm.formState.errors.email && <p className={errCls}>{credsForm.formState.errors.email.message}</p>}
            </div>
            <div>
              <div className="mb-1 flex justify-between">
                <label htmlFor="password" className="font-medium">Password</label>
                <Link to="/forgot-password" className="text-primary underline">Forgot password?</Link>
              </div>
              <input id="password" type="password" autoComplete="current-password" className={inputCls} {...credsForm.register('password')} />
              {credsForm.formState.errors.password && <p className={errCls}>{credsForm.formState.errors.password.message}</p>}
            </div>
            <button disabled={credsForm.formState.isSubmitting} className="h-11 w-full rounded-control bg-primary font-medium text-primary-foreground disabled:opacity-60">
              {credsForm.formState.isSubmitting ? 'Checking…' : 'Continue'}
            </button>
          </form>
        ) : (
          <form onSubmit={codeForm.handleSubmit(submitCode)} noValidate className="space-y-4">
            <div>
              <label htmlFor="code" className="mb-1 block font-medium">Authenticator code</label>
              <input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus className={`${inputCls} tracking-[0.4em]`} {...codeForm.register('code')} />
              <p className="mt-1 text-[12px] text-muted">Open your authenticator app and enter the 6-digit code.</p>
              {codeForm.formState.errors.code && <p className={errCls}>{codeForm.formState.errors.code.message}</p>}
            </div>
            <button disabled={codeForm.formState.isSubmitting} className="h-11 w-full rounded-control bg-primary font-medium text-primary-foreground disabled:opacity-60">
              {codeForm.formState.isSubmitting ? 'Verifying…' : 'Sign in'}
            </button>
            <button type="button" onClick={() => { setMfaToken(null); setFormError(null) }} className="w-full text-muted underline">Use a different account</button>
          </form>
        )}

        {USE_MOCK && (
          <div className="mt-6 rounded-control border border-border p-3 text-[12px] text-muted">
            <p className="font-medium text-foreground">Demo mode (no backend)</p>
            <p>superadmin@, moderator@ or tenant@example.com</p>
            <p>Password Admin@12345678 · Code {DEMO_TOTP}</p>
          </div>
        )}
      </div>
    </main>
  )
}
