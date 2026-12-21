import { CheckCircle2, CircleDashed, Clock, Search, XCircle } from 'lucide-react'

const MAP = {
  success: { cls: 'text-success', Icon: CheckCircle2 },
  warning: { cls: 'text-warning', Icon: Clock },
  info: { cls: 'text-info', Icon: Search },
  destructive: { cls: 'text-destructive', Icon: XCircle },
  neutral: { cls: 'text-muted', Icon: CircleDashed },
} as const

/** Status is always icon + text, never colour alone. */
export function StatusBadge({ tone, children }: { tone: keyof typeof MAP; children: string }) {
  const { cls, Icon } = MAP[tone]
  return <span className={`inline-flex items-center gap-1 font-medium ${cls}`}><Icon size={14} aria-hidden />{children}</span>
}
