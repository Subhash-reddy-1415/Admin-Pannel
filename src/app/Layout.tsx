import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, LogOut, Menu, Monitor, Moon, Search, Sun, X } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { useIdleTimeout } from '@/features/auth/useIdleTimeout'
import { ROLE_LABEL } from '@/lib/permissions'
import { useTenantsEnabled } from '@/features/settings/useTenantsEnabled'
import { visibleNav } from './nav'
import { useTheme } from './theme'

export function Layout() {
  const { profile, can, signOut, signedInAt } = useAuth()
  const { mode, setMode } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [drawer, setDrawer] = useState(false)
  const stayRef = useRef<HTMLButtonElement>(null)

  const expire = useCallback(() => { void signOut('expired').then(() => navigate('/session-expired', { replace: true })) }, [signOut, navigate])
  const { warning, stay } = useIdleTimeout(signedInAt, expire)

  useEffect(() => setDrawer(false), [location.pathname])
  useEffect(() => { if (warning) stayRef.current?.focus() }, [warning])

  if (!profile) return null
  const { enabled: tenantsOn } = useTenantsEnabled()
  const items = visibleNav(can, tenantsOn)
  const nextMode = mode === 'system' ? 'light' : mode === 'light' ? 'dark' : 'system'
  const ModeIcon = mode === 'system' ? Monitor : mode === 'light' ? Sun : Moon

  const sidebar = (
    <nav aria-label="Main" className="flex h-full w-64 flex-col gap-1 overflow-y-auto border-r border-border bg-card p-3">
      <p className="px-3 py-2 text-[16px] font-semibold text-primary">Matrimony Admin</p>
      {items.map(({ label, path, icon: Icon }) => (
        <NavLink key={path} to={path}
          className={({ isActive }) => `flex h-10 items-center gap-3 rounded-control px-3 ${isActive ? 'bg-primary text-primary-foreground font-medium' : 'text-foreground hover:bg-background'}`}>
          <Icon size={18} aria-hidden /> {label}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <div className="flex h-full">
      <aside className="hidden lg:block">{sidebar}</aside>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/50" aria-label="Close menu" onClick={() => setDrawer(false)} />
          <div className="relative h-full w-64">{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-3 border-b border-border bg-card px-4">
          <button className="lg:hidden" aria-label="Open menu" onClick={() => setDrawer(true)}>{drawer ? <X size={20} /> : <Menu size={20} />}</button>
          <label className="relative hidden max-w-sm flex-1 md:block">
            <span className="sr-only">Search</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <input type="search" placeholder="Search users, reports, tickets" className="h-9 w-full rounded-control border border-border bg-background pl-9 pr-3" />
          </label>
          <div className="ml-auto flex items-center gap-3">
            {profile.tenant && <span className="rounded-control border border-border px-2 py-1 text-[12px]">{profile.tenant.name}</span>}
            <button aria-label="Notifications" className="text-muted"><Bell size={18} /></button>
            <button aria-label={`Theme: ${mode}. Switch to ${nextMode}`} onClick={() => setMode(nextMode)} className="text-muted"><ModeIcon size={18} /></button>
            <div className="hidden text-right leading-tight sm:block">
              <p className="font-medium">{profile.name}</p>
              <p className="text-[12px] text-muted">{ROLE_LABEL[profile.role]}</p>
            </div>
            <button onClick={() => void signOut('manual')} className="flex h-9 items-center gap-1 rounded-control border border-border px-3"><LogOut size={16} aria-hidden /> Sign out</button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-6"><Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Outlet /></Suspense></main>
      </div>

      {warning && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="idle-title" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-card border border-border bg-card p-6">
            <h2 id="idle-title" className="mb-2 text-[20px] font-semibold">Still there?</h2>
            <p className="mb-4 text-muted">You will be signed out in 2 minutes because of inactivity.</p>
            <div className="flex gap-2">
              <button ref={stayRef} onClick={stay} className="h-10 flex-1 rounded-control bg-primary font-medium text-primary-foreground">Stay signed in</button>
              <button onClick={() => void signOut('manual')} className="h-10 rounded-control border border-border px-4">Sign out</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
