import { StatusBadge } from '@/components/StatusBadge'
import type { PayStatus } from './types'

/** Status comes from verified Razorpay webhooks. This badge only shows it. */
export function PaymentStatusBadge({ status }: { status: PayStatus | string }) {
  switch (status) {
    case 'paid': return <StatusBadge tone="success">Paid</StatusBadge>
    case 'pending': return <StatusBadge tone="warning">Waiting for confirmation</StatusBadge>
    case 'failed': return <StatusBadge tone="destructive">Failed</StatusBadge>
    case 'refunded': return <StatusBadge tone="info">Refunded</StatusBadge>
    case 'partially_refunded': return <StatusBadge tone="info">Partly refunded</StatusBadge>
    default: return <StatusBadge tone="neutral">{String(status)}</StatusBadge>
  }
}
