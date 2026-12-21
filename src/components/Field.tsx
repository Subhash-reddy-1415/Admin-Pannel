import type { ReactNode } from 'react'

export const inputCls = 'h-11 w-full rounded-control border border-border bg-card px-3 text-foreground placeholder:text-muted'
export const primaryBtn = 'h-11 rounded-control bg-primary px-4 font-medium text-primary-foreground disabled:opacity-60'
export const secondaryBtn = 'h-11 rounded-control border border-border px-4 disabled:opacity-60'

export function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-[12px] text-muted">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-[12px] text-destructive">{error}</p>}
    </div>
  )
}
