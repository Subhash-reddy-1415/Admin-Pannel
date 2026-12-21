import { StatusBadge } from '@/components/StatusBadge'
import type { AnnouncementItem } from './types'

export const AnnouncementStatus = ({ status }: { status: AnnouncementItem['status'] }) =>
  status === 'draft' ? <StatusBadge tone="neutral">Draft</StatusBadge> : status === 'scheduled' ? <StatusBadge tone="info">Scheduled</StatusBadge> : status === 'sent' ? <StatusBadge tone="success">Sent</StatusBadge> : <StatusBadge tone="neutral">Cancelled</StatusBadge>
