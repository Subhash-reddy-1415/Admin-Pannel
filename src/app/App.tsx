import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider'
import { RequireAuth, RequirePermission } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { AccessDeniedPage, NotFoundPage, SessionExpiredPage } from '@/features/auth/StatusPages'
import { ScreenPlaceholder } from '@/features/placeholder/ScreenPlaceholder'
import { homeRouteFor } from '@/lib/permissions'
import { Layout } from './Layout'
import { useTenantsEnabled } from '@/features/settings/useTenantsEnabled'
import { NAV } from './nav'
import { ThemeProvider } from './theme'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } }, // never auto-retry; writes especially
})

// Route-level code splitting keeps the first load small: each screen is fetched only when someone opens it.
function screen(load: () => Promise<Record<string, unknown>>, name: string) {
  return lazy(() => load().then((m) => ({ default: m[name] as ComponentType })))
}
const DashboardPage = screen(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage')
const AcceptInvitePage = screen(() => import('@/features/auth/AcceptInvitePage'), 'AcceptInvitePage')
const ForgotPasswordPage = screen(() => import('@/features/auth/PasswordResetPages'), 'ForgotPasswordPage')
const ResetPasswordPage = screen(() => import('@/features/auth/PasswordResetPages'), 'ResetPasswordPage')
const AuditPage = screen(() => import('@/features/audit/AuditPage'), 'AuditPage')
const PlansPage = screen(() => import('@/features/billing/PlansPage'), 'PlansPage')
const GuardiansPage = screen(() => import('@/features/guardians/GuardiansPage'), 'GuardiansPage')
const GuardianDetailPage = screen(() => import('@/features/guardians/GuardianDetailPage'), 'GuardianDetailPage')
const AnnouncementsPage = screen(() => import('@/features/announcements/AnnouncementsPage'), 'AnnouncementsPage')
const AnnouncementDetailPage = screen(() => import('@/features/announcements/AnnouncementDetailPage'), 'AnnouncementDetailPage')
const MasterDataPage = screen(() => import('@/features/masterdata/MasterDataPage'), 'MasterDataPage')
const SettingsPage = screen(() => import('@/features/settings/SettingsPage'), 'SettingsPage')
const AccountPage = screen(() => import('@/features/account/AccountPage'), 'AccountPage')
const TenantsPage = screen(() => import('@/features/tenants/TenantsPage'), 'TenantsPage')
const PaymentsPage = screen(() => import('@/features/billing/PaymentsPage'), 'PaymentsPage')
const EnforcementPage = screen(() => import('@/features/enforcement/EnforcementPage'), 'EnforcementPage')
const GrievanceDetailPage = screen(() => import('@/features/grievances/GrievanceDetailPage'), 'GrievanceDetailPage')
const GrievancesPage = screen(() => import('@/features/grievances/GrievancesPage'), 'GrievancesPage')
const ModerationPage = screen(() => import('@/features/moderation/ModerationPage'), 'ModerationPage')
const PrivacyDetailPage = screen(() => import('@/features/privacy/PrivacyDetailPage'), 'PrivacyDetailPage')
const PrivacyPage = screen(() => import('@/features/privacy/PrivacyPage'), 'PrivacyPage')
const ReportDetailPage = screen(() => import('@/features/reports/ReportDetailPage'), 'ReportDetailPage')
const ReportsPage = screen(() => import('@/features/reports/ReportsPage'), 'ReportsPage')
const ReviewPage = screen(() => import('@/features/verification/ReviewPage'), 'ReviewPage')
const VerificationPage = screen(() => import('@/features/verification/VerificationPage'), 'VerificationPage')
const UserDetailPage = screen(() => import('@/features/users/UserDetailPage'), 'UserDetailPage')
const UsersPage = screen(() => import('@/features/users/UsersPage'), 'UsersPage')
const StaffPage = screen(() => import('@/features/staff/StaffPage'), 'StaffPage')

// Screens built so far; everything else shows the placeholder until its turn.
const SCREENS: Record<string, ReactNode> = {
  '/users': <UsersPage />,
  '/verification': <VerificationPage />,
  '/reports': <ReportsPage />,
  '/moderation': <ModerationPage />,
  '/enforcement': <EnforcementPage />,
  '/grievances': <GrievancesPage />,
  '/guardians': <GuardiansPage />,
  '/privacy': <PrivacyPage />,
  '/billing/plans': <PlansPage />,
  '/billing/payments': <PaymentsPage />,
  '/announcements': <AnnouncementsPage />,
  '/master-data': <MasterDataPage />,
  '/settings': <SettingsPage />,
  '/account': <AccountPage />,
  '/tenants': <TenantsPage />,
  '/staff': <StaffPage />,
  '/audit': <AuditPage />,
  '/dashboard': <DashboardPage />,
}

/** Hidden until Phase 3: the screen only exists while the Tenants flag is on. */
function TenantsGate({ children }: { children: ReactNode }) {
  const { enabled, loading } = useTenantsEnabled()
  if (loading) return <p role="status" className="text-muted">Loading…</p>
  return enabled ? <>{children}</> : <NotFoundPage />
}

function HomeRedirect() {
  const { profile } = useAuth()
  return <Navigate to={profile ? homeRouteFor(profile.role) : '/login'} replace />
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BrowserRouter>
          <AuthProvider>
            <Suspense fallback={<p role="status" className="p-8 text-muted">Loading…</p>}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
              <Route path="/invite/:token" element={<AcceptInvitePage />} />
              <Route path="/session-expired" element={<SessionExpiredPage />} />
              <Route element={<RequireAuth />}>
                <Route element={<Layout />}>
                  <Route index element={<HomeRedirect />} />
                  {NAV.map((n) => (
                    <Route key={n.path} element={<RequirePermission need={n.need} />}>
                      <Route path={n.path} element={n.flag === 'tenants' ? <TenantsGate>{SCREENS[n.path]}</TenantsGate> : SCREENS[n.path] ?? <ScreenPlaceholder item={n} />} />
                    </Route>
                  ))}
                  <Route element={<RequirePermission need="users.read" />}>
                    <Route path="/users/:id" element={<UserDetailPage />} />
                  </Route>
                  <Route element={<RequirePermission need="verification.review" />}>
                    <Route path="/verification/:id" element={<ReviewPage />} />
                  </Route>
                  <Route element={<RequirePermission need="reports.handle" />}>
                    <Route path="/reports/:id" element={<ReportDetailPage />} />
                  </Route>
                  <Route element={<RequirePermission need="grievances.manage" />}>
                    <Route path="/grievances/:id" element={<GrievanceDetailPage />} />
                  </Route>
                  <Route element={<RequirePermission need="privacy.manage" />}>
                    <Route path="/privacy/:id" element={<PrivacyDetailPage />} />
                  </Route>
                  <Route element={<RequirePermission need="guardians.manage" />}>
                    <Route path="/guardians/:id" element={<GuardianDetailPage />} />
                  </Route>
                  <Route element={<RequirePermission need="announcements.manage" />}>
                    <Route path="/announcements/:id" element={<AnnouncementDetailPage />} />
                  </Route>
                  <Route path="/403" element={<AccessDeniedPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Route>
            </Routes>
            </Suspense>
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
