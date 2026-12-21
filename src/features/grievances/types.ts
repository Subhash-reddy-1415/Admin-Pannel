export type GStatus = 'received' | 'acknowledged' | 'resolved'
export interface GrievanceItem {
  id: string; category: string; category_label: string; subject: string; received_at: string; channel: string
  status: GStatus; assignee: { id: string; name: string } | null; mine: boolean
  complainant: { name: string; contact_masked: string }
  ack_hours: number; ack_due_at: string; acknowledged_at: string | null
  resolve_hours: number; resolve_rule: string; resolve_due_at: string; resolved_at: string | null
  next_due_at: string | null; next_due_kind: 'acknowledge' | 'resolve' | null
}
export interface GrievanceDetail extends GrievanceItem {
  description: string
  related_user: { id: string; name: string } | null
  order_required: boolean
  order: { authority: string; reference: string; order_date: string; summary: string; recorded_by: string; recorded_at: string } | null
  resolution: { outcome: string; message: string } | null
  timeline: { at: string; actor: string; text: string }[]
}
export const OUTCOMES: [string, string][] = [['content_removed', 'Content removed'], ['no_action', 'No action needed'], ['information_provided', 'Information provided']]
