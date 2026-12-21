import {
  BarChart3, Users, BadgeCheck, Flag, Image, Gavel, MessageSquareWarning, ShieldQuestion, Link2,
  CreditCard, Receipt, Megaphone, ListTree, Building2, UserCog, ScrollText, Settings, UserRound,
  type LucideIcon,
} from 'lucide-react'
import type { Permission } from '@/lib/permissions'

export interface NavItem {
  label: string
  path: string
  icon: LucideIcon
  need: Permission
  summary: string
  /** Endpoints the backend team still has to build (proposed in the documentation). */
  endpoints: string[]
  flag?: 'tenants'
}

/** Menu items a role cannot open are not shown. Order follows the documentation. */
export const NAV: NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: BarChart3, need: 'analytics.read', summary: 'Signups, active users, pending verifications, open reports, SLA breaches, matches and revenue (SuperAdmin only), scoped to role and tenant.', endpoints: ['GET /admin/analytics/summary', 'GET /admin/analytics/trends'] },
  { label: 'Users', path: '/users', icon: Users, need: 'users.read', summary: 'Searchable user list with masked contact details, and a user detail view with verify, warn, suspend, ban, force logout and delete.', endpoints: ['GET /admin/users', 'GET /admin/users/{id}', 'POST /admin/users/{id}/reveal', 'POST /admin/users/{id}/actions'] },
  { label: 'Verification queue', path: '/verification', icon: BadgeCheck, need: 'verification.review', summary: 'Oldest first, document beside profile. Claim lock stops double review; documents open through signed URLs only.', endpoints: ['GET /admin/verifications', 'POST /admin/verifications/{id}/claim', 'POST /admin/verifications/{id}/decision'] },
  { label: 'Reports', path: '/reports', icon: Flag, need: 'reports.handle', summary: 'Reporter, reported user, category, severity, age and SLA timer. Shows only the reported messages and nearby context.', endpoints: ['GET /admin/reports', 'GET /admin/reports/{id}', 'POST /admin/reports/{id}/actions'] },
  { label: 'Content moderation', path: '/moderation', icon: Image, need: 'moderation.handle', summary: 'Pending photos and bio text and fake-profile flags. Images stay blurred until opened.', endpoints: ['GET /admin/moderation/items', 'POST /admin/moderation/decisions'] },
  { label: 'Suspensions and appeals', path: '/enforcement', icon: Gavel, need: 'enforcement.manage', summary: 'Active actions, expiry and appeals. An appeal goes to a different reviewer.', endpoints: ['GET /admin/sanctions', 'GET /admin/appeals', 'POST /admin/sanctions/{id}/lift', 'POST /admin/appeals/{id}/decision'] },
  { label: 'Grievances', path: '/grievances', icon: MessageSquareWarning, need: 'grievances.manage', summary: 'Tickets sorted by nearest deadline with a countdown (24 hours to acknowledge, 7 days to resolve).', endpoints: ['GET /admin/grievances', 'PATCH /admin/grievances/{id}'] },
  { label: 'Privacy requests', path: '/privacy', icon: ShieldQuestion, need: 'privacy.manage', summary: 'Access, correction, deletion, export and consent withdrawal. Deletion within 30 days; payment records kept 7 years.', endpoints: ['GET /admin/privacyrequests', 'PATCH /admin/privacyrequests/{id}'] },
  { label: 'Parent links', path: '/guardians', icon: Link2, need: 'guardians.manage', summary: 'Parent, child, verification and approval status. The adult user’s consent is required.', endpoints: ['GET /admin/guardian-links', 'PATCH /admin/guardian-links/{id}'] },
  { label: 'Plans and subscriptions', path: '/billing/plans', icon: CreditCard, need: 'billing.plans', summary: 'Plans, price, limits and active subscribers. Price changes do not alter running subscriptions.', endpoints: ['GET/POST/PATCH /admin/plans', 'GET /admin/subscriptions'] },
  { label: 'Payments and refunds', path: '/billing/payments', icon: Receipt, need: 'payments.read', summary: 'Razorpay ID, amount, status and invoice. Refunds use an idempotency key; status comes from verified webhooks.', endpoints: ['GET /admin/payments', 'POST /admin/payments/{id}/refund'] },
  { label: 'Announcements', path: '/announcements', icon: Megaphone, need: 'announcements.manage', summary: 'Push and email campaigns: draft, preview, schedule, cancel. Respects notification preferences.', endpoints: ['/admin/announcements'] },
  { label: 'Master data', path: '/master-data', icon: ListTree, need: 'masterdata.manage', summary: 'Religion, caste, location, education and occupation lists. Values in use cannot be deleted.', endpoints: ['/admin/master-data'] },
  { label: 'Tenants', path: '/tenants', icon: Building2, need: 'tenants.manage', flag: 'tenants', summary: 'Tenant name, branding, user count and moderators. Hidden behind a feature flag until Phase 3.', endpoints: ['/admin/tenants'] },
  { label: 'Staff and roles', path: '/staff', icon: UserCog, need: 'staff.manage', summary: 'Invite, change role, disable and reset 2FA. The last SuperAdmin cannot be disabled and nobody can change their own role.', endpoints: ['/admin/staff'] },
  { label: 'Audit logs', path: '/audit', icon: ScrollText, need: 'audit.read', summary: 'Read-only record of actor, action, target, reason, IP and time.', endpoints: ['GET /admin/audit-logs', 'POST /admin/exports'] },
  { label: 'Settings and feature flags', path: '/settings', icon: Settings, need: 'settings.manage', summary: 'Feature flags, compatibility weights (must total 100%), interest limits and upload limits, with change history.', endpoints: ['/admin/settings'] },
  { label: 'My account', path: '/account', icon: UserRound, need: 'account.manage', summary: 'Profile, password, 2FA and active sessions.', endpoints: ['GET /admin/me'] },
]

export const visibleNav = (can: (p: Permission) => boolean, tenantsOn: boolean) =>
  NAV.filter((n) => can(n.need) && (n.flag !== 'tenants' || tenantsOn))
