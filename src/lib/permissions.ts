export type Role = 'superadmin' | 'moderator' | 'tenant_moderator'

export const ROLE_LABEL: Record<Role, string> = {
  superadmin: 'SuperAdmin',
  moderator: 'Moderator',
  tenant_moderator: 'Tenant Moderator',
}

export const ALL_PERMISSIONS = [
  'analytics.read',
  'users.read',
  'users.edit',
  'users.reveal',
  'users.suspend',
  'users.ban',
  'users.ban.recommend',
  'verification.review',
  'reports.handle',
  'moderation.handle',
  'enforcement.manage',
  'grievances.manage',
  'privacy.manage',
  'guardians.manage',
  'billing.plans',
  'payments.read',
  'payments.refund',
  'announcements.manage',
  'masterdata.manage',
  'tenants.manage',
  'staff.manage',
  'audit.read',
  'audit.export',
  'settings.manage',
  'account.manage',
] as const

export type Permission = (typeof ALL_PERMISSIONS)[number]

/**
 * Fallback/mock mapping derived from the capability table in the documentation.
 * In production the server sends permissions[] from GET /admin/me and that list wins.
 * Confirm against the original backend matrix (the Yes/No marks were unreadable in the copy).
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  superadmin: [...ALL_PERMISSIONS].filter((p) => p !== 'users.ban.recommend'),
  moderator: [
    'analytics.read', 'users.read', 'users.suspend', 'users.ban.recommend',
    'verification.review', 'reports.handle', 'moderation.handle', 'enforcement.manage',
    'grievances.manage', 'guardians.manage', 'audit.read', 'account.manage',
  ],
  tenant_moderator: [
    'analytics.read', 'users.read', 'users.suspend', 'verification.review',
    'reports.handle', 'moderation.handle', 'enforcement.manage', 'audit.read', 'account.manage',
  ],
}

export function hasPermission(list: readonly Permission[], need: Permission): boolean {
  return list.includes(need)
}

/** SuperAdmin lands on the Dashboard; the other roles land on the Verification queue. */
export function homeRouteFor(role: Role): string {
  return role === 'superadmin' ? '/dashboard' : '/verification'
}
