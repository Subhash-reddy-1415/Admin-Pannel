export interface TenantRow {
  id: string; name: string; status: 'active' | 'suspended'
  branding: { display_name: string; primary_color: string; tagline: string }
  user_count: number
  moderators: { id: string; name: string; email: string; status: string }[]
  version: number; created_at: string; suspended_reason: string | null
}
