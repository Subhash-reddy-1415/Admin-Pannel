import { Crown } from 'lucide-react'
import { StatusBadge } from '@/components/StatusBadge'

export type UserStatus = 'active' | 'suspended' | 'banned'
export type Verification = 'unverified' | 'pending' | 'verified' | 'rejected'

export function UserStatusBadge({ status }: { status: UserStatus }) {
  return status === 'active' ? <StatusBadge tone="success">Active</StatusBadge>
    : status === 'suspended' ? <StatusBadge tone="warning">Suspended</StatusBadge>
    : <StatusBadge tone="destructive">Banned</StatusBadge>
}

export function VerificationBadge({ value }: { value: Verification }) {
  return value === 'verified' ? <StatusBadge tone="success">Verified</StatusBadge>
    : value === 'pending' ? <StatusBadge tone="info">In review</StatusBadge>
    : value === 'rejected' ? <StatusBadge tone="destructive">Rejected</StatusBadge>
    : <StatusBadge tone="neutral">Not submitted</StatusBadge>
}

export function PlanBadge({ plan }: { plan: 'free' | 'premium' }) {
  return plan === 'premium'
    ? <span className="inline-flex items-center gap-1 font-medium text-premium"><Crown size={14} aria-hidden /> Premium</span>
    : <span className="text-muted">Free</span>
}
