import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, setCsrfToken, setSessionLostHandler } from '@/lib/api-client'
import { hasPermission, type Permission, type Role } from '@/lib/permissions'

export interface AdminProfile {
  id: string
  name: string
  email: string
  role: Role
  tenant: { id: string; name: string } | null
  permissions: Permission[]
  /** Sent by the server with the profile. Kept in memory only and sent back on every write. */
  csrf_token?: string
}

type Status = 'loading' | 'authenticated' | 'anonymous'
interface AuthValue {
  status: Status
  profile: AdminProfile | null
  signedInAt: number | null
  startSession: (p: AdminProfile) => void
  signOut: (reason?: 'manual' | 'expired') => Promise<void>
  reloadPermissions: () => Promise<void>
  can: (p: Permission) => boolean
  endedBy: 'manual' | 'expired' | null
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [status, setStatus] = useState<Status>('loading')
  const [profile, setProfile] = useState<AdminProfile | null>(null)
  const [signedInAt, setSignedInAt] = useState<number | null>(null)
  const [endedBy, setEndedBy] = useState<'manual' | 'expired' | null>(null)

  const clear = useCallback((reason: 'manual' | 'expired') => {
    setProfile(null)
    setSignedInAt(null)
    setCsrfToken(null)
    setEndedBy(reason)
    setStatus('anonymous')
    qc.clear() // no cached personal data after logout
  }, [qc])

  const startSession = useCallback((p: AdminProfile) => {
    setCsrfToken(p.csrf_token ?? null)
    setProfile(p)
    setSignedInAt(Date.now())
    setEndedBy(null)
    setStatus('authenticated')
  }, [])

  const signOut = useCallback(async (reason: 'manual' | 'expired' = 'manual') => {
    try { await api('POST', '/auth/logout') } catch { /* session may already be gone */ }
    clear(reason)
  }, [clear])

  const reloadPermissions = useCallback(async () => {
    const p = await api<AdminProfile>('GET', '/me')
    if (p.csrf_token) setCsrfToken(p.csrf_token)
    setProfile(p)
  }, [])

  useEffect(() => {
    setSessionLostHandler(() => clear('expired'))
    api<AdminProfile>('GET', '/me')
      .then((p) => { setCsrfToken(p.csrf_token ?? null); setProfile(p); setSignedInAt(Date.now()); setStatus('authenticated') })
      .catch(() => setStatus('anonymous'))
    return () => setSessionLostHandler(null)
  }, [clear])

  const value = useMemo<AuthValue>(() => ({
    status, profile, signedInAt, startSession, signOut, reloadPermissions, endedBy,
    can: (p) => (profile ? hasPermission(profile.permissions, p) : false),
  }), [status, profile, signedInAt, startSession, signOut, reloadPermissions, endedBy])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
