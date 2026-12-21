export type LinkStatus = 'requested' | 'approved' | 'revoked' | 'rejected'
export type ConsentStatus = 'pending' | 'given' | 'declined' | 'withdrawn'
export type ParentVerification = 'verified' | 'pending' | 'rejected'
export interface GuardianItem {
  id: string; status: LinkStatus; requested_at: string; decided_at: string | null; decided_by: string | null
  parent: { name: string; relation: string; phone_masked: string; email_masked: string; verification: ParentVerification }
  child: { id: string; name: string; age: number }
  consent: { status: ConsentStatus; at: string | null; fields: string[] }
  shared_fields: string[]; needs_attention: boolean
}
export interface GuardianDetail extends GuardianItem {
  note: string
  available_fields: string[]
  timeline: { at: string; actor: string; text: string }[]
}
