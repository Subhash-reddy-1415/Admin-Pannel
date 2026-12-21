import { describe, expect, it } from 'vitest'
import { DEFAULT_ROLE_PERMISSIONS, hasPermission, homeRouteFor } from './permissions'

describe('role permissions', () => {
  it('lets only SuperAdmin handle payments, staff and settings', () => {
    for (const p of ['payments.read', 'payments.refund', 'staff.manage', 'settings.manage'] as const) {
      expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.superadmin, p)).toBe(true)
      expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.moderator, p)).toBe(false)
      expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.tenant_moderator, p)).toBe(false)
    }
  })
  it('Moderator can only recommend a permanent ban; Tenant Moderator cannot', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.superadmin, 'users.ban')).toBe(true)
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.moderator, 'users.ban')).toBe(false)
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.moderator, 'users.ban.recommend')).toBe(true)
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.tenant_moderator, 'users.ban.recommend')).toBe(false)
  })
  it('no one but SuperAdmin can edit users', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS.moderator, 'users.edit')).toBe(false)
  })
  it('lands SuperAdmin on Dashboard and others on Verification', () => {
    expect(homeRouteFor('superadmin')).toBe('/dashboard')
    expect(homeRouteFor('moderator')).toBe('/verification')
    expect(homeRouteFor('tenant_moderator')).toBe('/verification')
  })
})
