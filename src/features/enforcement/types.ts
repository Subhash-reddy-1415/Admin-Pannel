export interface SanctionItem {
  id: string
  user: { id: string; name: string; tenant: { name: string } | null }
  type: 'suspension' | 'ban'
  reason: string
  issued_by: { id: string; name: string }
  issued_by_me: boolean
  started_at: string
  expires_at: string | null
  status: 'active' | 'lifted' | 'expired'
  ended_at: string | null
  end_note: string
  appeal: { id: string; status: 'pending' | 'upheld' | 'overturned' } | null
}
export interface AppealItem {
  id: string
  status: 'pending' | 'upheld' | 'overturned'
  message: string
  submitted_at: string
  decided_by: { id: string; name: string } | null
  decided_at: string | null
  decision_reason: string
  user: { id: string; name: string; tenant: { name: string } | null }
  sanction: { id: string; type: 'suspension' | 'ban'; reason: string; issued_by: { id: string; name: string }; issued_by_me: boolean; expires_at: string | null }
  can_decide: boolean
  blocked_reason: string | null
}
