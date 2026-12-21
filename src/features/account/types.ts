import type { Role } from '@/lib/permissions'
export interface SessionRow { id: string; device: string; ip: string; created_at: string; last_active_at: string; current: boolean }
export interface AccountData {
  profile: { id: string; name: string; role: Role; tenant: { id: string; name: string } | null }
  password: { changed_at: string }
  two_fa: { enabled: boolean; enrolled_at: string; recovery_codes_left: number }
  sessions: SessionRow[]
}
