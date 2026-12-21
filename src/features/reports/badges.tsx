import { StatusBadge } from '@/components/StatusBadge'
import type { ReportItem, Severity } from './types'

export const SeverityBadge = ({ severity }: { severity: Severity }) =>
  severity === 'High' ? <StatusBadge tone="destructive">High</StatusBadge> : severity === 'Medium' ? <StatusBadge tone="warning">Medium</StatusBadge> : <StatusBadge tone="neutral">Low</StatusBadge>

export function ReportStatus({ r }: { r: Pick<ReportItem, 'status' | 'resolution'> }) {
  if (r.status === 'escalated') return <StatusBadge tone="info">Escalated</StatusBadge>
  if (r.status === 'resolved') return <StatusBadge tone="success">{r.resolution === 'dismissed' ? 'Dismissed' : r.resolution === 'warned' ? 'Warned' : 'Suspended'}</StatusBadge>
  return <StatusBadge tone="warning">Open</StatusBadge>
}
