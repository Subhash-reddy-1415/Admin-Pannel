export type Channel = 'push' | 'email'
export interface Audience { plan: 'all' | 'free' | 'premium'; verification: 'any' | 'verified' | 'unverified'; city: string }
export interface ChannelStats { recipients: number; skipped: number; delivered: number; failed: number }
export interface Stats { targeted: number; push: ChannelStats; email: ChannelStats }
export interface Estimate { audience_total: number; push: { recipients: number; skipped: number }; email: { recipients: number; skipped: number } }
export interface AnnouncementItem {
  id: string; title: string; body: string; channels: Channel[]; audience: Audience; status: 'draft' | 'scheduled' | 'sent' | 'cancelled'
  scheduled_at: string | null; sent_at: string | null; created_at: string; updated_at: string; created_by: string; version: number; stats: Stats | null
}
export interface AnnouncementDetail extends AnnouncementItem { estimate: Estimate; timeline: { at: string; actor: string; text: string }[] }
export const PUSH_MAX = 178

export function audienceText(a: Audience): string {
  const parts = [a.plan === 'all' ? 'All plans' : a.plan === 'free' ? 'Free members' : 'Premium members', a.verification === 'any' ? '' : a.verification === 'verified' ? 'verified' : 'not verified', a.city].filter(Boolean)
  return parts.join(', ')
}
