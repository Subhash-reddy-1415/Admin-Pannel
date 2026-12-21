import type { ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="grid min-h-full place-items-center p-4">
      <div className="w-full max-w-sm rounded-card border border-border bg-card p-6">
        <div className="mb-6 flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-control bg-primary text-primary-foreground"><ShieldCheck size={18} aria-hidden /></span>
          <div>
            <h1 className="text-[20px] font-semibold leading-tight">{title}</h1>
            {subtitle && <p className="text-[12px] text-muted">{subtitle}</p>}
          </div>
        </div>
        {children}
      </div>
    </main>
  )
}

export function FormError({ children }: { children: ReactNode }) {
  return <p role="alert" className="mb-4 rounded-control border border-destructive p-3 text-destructive">{children}</p>
}
