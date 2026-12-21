import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api-client'
import { useAuth } from '@/features/auth/AuthProvider'
import type { SettingsData } from './types'

/**
 * Tenants stay hidden until Phase 3. They show when VITE_FEATURE_TENANTS is true, or when a SuperAdmin
 * switches on the "Tenants" feature flag in Settings. Switching it takes effect straight away.
 */
export function useTenantsEnabled(): { enabled: boolean; loading: boolean } {
  const { can } = useAuth()
  const env = import.meta.env.VITE_FEATURE_TENANTS === 'true'
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api<SettingsData>('GET', '/settings'), enabled: !env && can('settings.manage'), staleTime: 60_000 })
  return { enabled: env || !!q.data?.flags.items.find((f) => f.key === 'tenants')?.enabled, loading: !env && q.isLoading }
}
