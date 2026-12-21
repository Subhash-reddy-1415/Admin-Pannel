import { StatusBadge } from '@/components/StatusBadge'
import type { ConsentStatus, LinkStatus, ParentVerification } from './types'

export const ConsentBadge = ({ status }: { status: ConsentStatus }) =>
  status === 'given' ? <StatusBadge tone="success">Member agreed</StatusBadge> : status === 'pending' ? <StatusBadge tone="warning">Member has not answered</StatusBadge> : status === 'declined' ? <StatusBadge tone="destructive">Member declined</StatusBadge> : <StatusBadge tone="destructive">Member withdrew consent</StatusBadge>

export const LinkBadge = ({ status }: { status: LinkStatus }) =>
  status === 'requested' ? <StatusBadge tone="info">Waiting for review</StatusBadge> : status === 'approved' ? <StatusBadge tone="success">Approved</StatusBadge> : status === 'revoked' ? <StatusBadge tone="neutral">Revoked</StatusBadge> : <StatusBadge tone="neutral">Rejected</StatusBadge>

export const ParentVerificationBadge = ({ value }: { value: ParentVerification }) =>
  value === 'verified' ? <StatusBadge tone="success">Parent verified</StatusBadge> : value === 'pending' ? <StatusBadge tone="warning">Parent not verified yet</StatusBadge> : <StatusBadge tone="destructive">Parent rejected</StatusBadge>
