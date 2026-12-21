export type PrivacyType = 'access' | 'correction' | 'deletion' | 'export' | 'consent_withdrawal'
export type PrivacyStatus = 'received' | 'identity_verified' | 'fulfilled' | 'rejected'
export interface PrivacyItem {
  id: string; type: PrivacyType; type_label: string; received_at: string; channel: string; status: PrivacyStatus
  member: { id: string; name: string }
  due_at: string | null; deadline_days: number | null; resolved_at: string | null
  identity: { verified_by: string; method: string; at: string } | null
}
export interface PrivacyDetail extends Omit<PrivacyItem, 'member'> {
  details: { field?: string; current?: string; requested?: string; purpose?: string }
  outcome: string
  member: { id: string; name: string; status: 'active' | 'suspended' | 'banned' | 'deleted'; plan: 'free' | 'premium'; verification: 'unverified' | 'pending' | 'verified' | 'rejected' }
  retention: { payment_records: number; keep_years: number; keep_until: string | null } | null
  timeline: { at: string; actor: string; text: string }[]
}
export const TYPES: [PrivacyType, string][] = [['access', 'Access'], ['correction', 'Correction'], ['deletion', 'Deletion'], ['export', 'Export'], ['consent_withdrawal', 'Consent withdrawal']]
export const METHODS: [string, string][] = [['registered_phone', 'Matched the registered phone (one-time code)'], ['registered_email', 'Matched the registered email (one-time code)'], ['id_document', 'Checked an ID document']]
export const FULFIL_LABEL: Record<PrivacyType, string> = { access: 'Prepare data copy', correction: 'Apply correction', deletion: 'Delete account', export: 'Prepare data export', consent_withdrawal: 'Record withdrawal' }
