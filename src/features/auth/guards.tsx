import { Navigate, Outlet, useLocation } from 'react-router-dom'
import type { Permission } from '@/lib/permissions'
import { useAuth } from './AuthProvider'

/** Any signed-in admin. Keeps the return path so login can send them back. */
export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <p role="status" className="p-8 text-muted">Loading…</p>
  if (status === 'anonymous') return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

/** One helper for route access, so the rules live in one place. */
export function RequirePermission({ need }: { need: Permission }) {
  const { can } = useAuth()
  return can(need) ? <Outlet /> : <Navigate to="/403" replace />
}
