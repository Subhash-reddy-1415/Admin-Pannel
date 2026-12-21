export interface VerificationItem {
  id: string
  status: 'pending' | 'approved' | 'rejected' | 'reupload'
  submitted_at: string
  document_kind: string
  claimed_by: { id: string; name: string } | null
  claim_expires_at: string | null
  mine: boolean
  user: { id: string; name: string; age: number; gender: string; city: string; plan: 'free' | 'premium'; tenant: { name: string } | null }
}
export interface VerificationDetail extends VerificationItem {
  profile: Record<string, string>
  photos: { id: string; label: string; moderation: string }[]
  document: { id: string; kind: string }
}
