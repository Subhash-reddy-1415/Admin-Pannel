export interface PlanRow {
  id: string; name: string; description: string; price_inr: number; duration_months: number
  limits: { interests_per_day: number; contact_views_per_month: number; boosts_per_month: number }
  status: 'active' | 'retired'; version: number; created_at: string; active_subscribers: number
}
export interface SubRow {
  id: string; user: { id: string; name: string }; plan: { id: string; name: string }
  source: 'purchase' | 'grant'; granted_by: string | null; price_paid_inr: number; started_at: string; ends_at: string
}
export const months = (n: number) => `${n} ${n === 1 ? 'month' : 'months'}`

export type PayStatus = 'paid' | 'pending' | 'failed' | 'refunded' | 'partially_refunded'
export interface PaymentRow {
  id: string; order_id: string; user: { id: string; name: string }; plan: { id: string; name: string }
  amount_inr: number; refunded_inr: number; status: PayStatus; refund_pending: boolean; method: string
  created_at: string; webhook_verified_at: string | null; waiting_too_long: boolean; invoice_no: string | null; failure_reason: string | null
}
export interface PaymentDetail extends PaymentRow {
  captured_at: string | null
  refunds: { id: string; amount_inr: number; status: 'pending' | 'processed'; created_at: string; processed_at: string | null; reason: string; by: string }[]
  invoice: { number: string; issued_at: string; billed_to: string; description: string; amount_inr: number } | null
  refundable_inr: number
}
