import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, USE_MOCK, type Page } from '@/lib/api-client'
import { errorMessage, fieldErrors } from '@/lib/errors'
import { formatDateTimeIST } from '@/lib/format'
import { ROLE_LABEL, type Role } from '@/lib/permissions'
import { Field, inputCls, primaryBtn, secondaryBtn } from '@/components/Field'

const schema = z.object({
  name: z.string().trim().min(2, 'Enter the full name'),
  email: z.string().min(1, 'Enter an email').email('Enter a valid email'),
  role: z.enum(['superadmin', 'moderator', 'tenant_moderator']),
  tenant_id: z.string().optional(),
}).refine((v) => v.role !== 'tenant_moderator' || !!v.tenant_id, { path: ['tenant_id'], message: 'Choose a tenant' })
type Form = z.infer<typeof schema>

export function InviteDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { role: 'moderator', tenant_id: '' } })
  const role = form.watch('role') as Role
  const tenants = useQuery({ queryKey: ['tenants'], queryFn: () => api<Page<{ id: string; name: string }>>('GET', '/tenants?status=active&page_size=100') })
  const [result, setResult] = useState<{ email: string; expires: string; link?: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function submit(v: Form) {
    setError(null)
    try {
      const r = await api<{ invite_expires_at: string; dev_invite_link?: string }>('POST', '/staff/invite', { name: v.name, email: v.email, role: v.role, tenant_id: v.role === 'tenant_moderator' ? v.tenant_id : null })
      setResult({ email: v.email, expires: r.invite_expires_at, link: r.dev_invite_link })
      void qc.invalidateQueries({ queryKey: ['staff'] }); void qc.invalidateQueries({ queryKey: ['audit'] })
    } catch (e) {
      const f = fieldErrors(e)
      if (Object.keys(f).length) Object.entries(f).forEach(([k, msg]) => form.setError(k as keyof Form, { message: msg }))
      else setError(errorMessage(e))
    }
  }
  const { errors, isSubmitting } = form.formState

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="inv-title" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-card border border-border bg-card p-6">
        <h2 id="inv-title" className="mb-1 text-[20px] font-semibold">{result ? 'Invitation sent' : 'Invite staff member'}</h2>
        {result ? (
          <div className="space-y-4">
            <p className="text-muted">We emailed {result.email}. The link works once and expires {formatDateTimeIST(result.expires)}.</p>
            {USE_MOCK && result.link && <p className="rounded-control border border-border p-3 text-[12px] text-muted">Demo mode, open it to try the invite flow: <a className="break-all text-primary underline" href={result.link}>{result.link}</a></p>}
            <div className="flex justify-end"><button onClick={onClose} className={primaryBtn}>Done</button></div>
          </div>
        ) : (
          <form onSubmit={form.handleSubmit(submit)} noValidate className="space-y-4">
            <p className="text-muted">They will set a password and an authenticator from the emailed link.</p>
            <Field id="inv-name" label="Full name" error={errors.name?.message}><input id="inv-name" className={inputCls} {...form.register('name')} /></Field>
            <Field id="inv-email" label="Email" error={errors.email?.message}><input id="inv-email" type="email" className={inputCls} {...form.register('email')} /></Field>
            <Field id="inv-role" label="Role" error={errors.role?.message}>
              <select id="inv-role" className={inputCls} {...form.register('role')}>
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </Field>
            {role === 'tenant_moderator' && (
              <Field id="inv-tenant" label="Tenant" error={errors.tenant_id?.message}>
                <select id="inv-tenant" className={inputCls} {...form.register('tenant_id')}>
                  <option value="">Choose a tenant</option>
                  {tenants.data?.items.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Field>
            )}
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className={secondaryBtn}>Cancel</button>
              <button disabled={isSubmitting} className={primaryBtn}>{isSubmitting ? 'Sending…' : 'Send invitation'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
