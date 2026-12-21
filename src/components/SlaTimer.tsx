import { CheckCircle2, Clock, XCircle } from 'lucide-react'
import { formatDuration } from '@/lib/format'
import { useNow } from '@/lib/useNow'

/** Time left to act. Warns in the last quarter of the window and says "overdue" after it. Always icon plus text. */
export function SlaTimer({ createdAt, dueAt, resolvedAt, prefix }: { createdAt: string; dueAt: string; resolvedAt?: string | null; prefix?: string }) {
  const now = useNow()
  const due = new Date(dueAt).getTime(), start = new Date(createdAt).getTime()
  if (resolvedAt) {
    const met = new Date(resolvedAt).getTime() <= due
    return met ? <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 size={14} aria-hidden /> {prefix ? `${prefix} ` : ''}Done in time</span>
      : <span className="inline-flex items-center gap-1 text-destructive"><XCircle size={14} aria-hidden /> {prefix ? `${prefix} ` : ''}Done late</span>
  }
  const left = due - now
  if (left <= 0) return <span className="inline-flex items-center gap-1 font-medium text-destructive"><XCircle size={14} aria-hidden /> {prefix ? `${prefix}: ` : ''}Overdue by {formatDuration(left)}</span>
  if (left < (due - start) * 0.25) return <span className="inline-flex items-center gap-1 font-medium text-warning"><Clock size={14} aria-hidden /> {prefix ? `${prefix}: ` : ''}{formatDuration(left)} left</span>
  return <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 size={14} aria-hidden /> {prefix ? `${prefix}: ` : ''}{formatDuration(left)} left</span>
}
