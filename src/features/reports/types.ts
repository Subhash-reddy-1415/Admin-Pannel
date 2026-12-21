export type Severity = 'High' | 'Medium' | 'Low'
export interface ReportItem {
  id: string; category: string; severity: Severity; status: 'open' | 'escalated' | 'resolved'; resolution: 'dismissed' | 'warned' | 'suspended' | null
  created_at: string; resolved_at: string | null; due_at: string; sla_hours: number
  assignee: { id: string; name: string } | null; mine: boolean
  reported: { id: string; name: string }; reporter: { id: string; name: string }
}
export interface ReportDetail extends Omit<ReportItem, 'reported'> {
  note: string
  reported: { id: string; name: string; status: 'active' | 'suspended' | 'banned'; warnings: number; verification: 'unverified' | 'pending' | 'verified' | 'rejected'; prior_reports: number; tenant: { name: string } | null }
  messages: { id: string; at: string; sender: 'reported' | 'reporter'; sender_name: string; text: string; flagged: boolean; photo: boolean }[]
  photo: { user_id: string; media_id: string } | null
}
