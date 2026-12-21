import { Link } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { homeRouteFor } from '@/lib/permissions'

function Shell({ title, body, to, action }: { title: string; body: string; to: string; action: string }) {
  return (
    <main className="grid min-h-full place-items-center p-4">
      <div className="max-w-sm rounded-card border border-border bg-card p-6">
        <h1 className="mb-2 text-[20px] font-semibold">{title}</h1>
        <p className="mb-4 text-muted">{body}</p>
        <Link to={to} className="inline-flex h-10 items-center rounded-control bg-primary px-4 font-medium text-primary-foreground">{action}</Link>
      </div>
    </main>
  )
}

export function SessionExpiredPage() {
  return <Shell title="Session ended" body="You were signed out for security. Sign in again to continue." to="/login" action="Sign in" />
}

export function AccessDeniedPage() {
  const { profile } = useAuth()
  return <Shell title="Access denied" body="Your role cannot open this page. If you think this is a mistake, ask a SuperAdmin." to={profile ? homeRouteFor(profile.role) : '/login'} action="Go to my home page" />
}

/** Also shown for other tenants' records, so a Tenant Moderator cannot tell they exist. */
export function NotFoundPage() {
  const { profile } = useAuth()
  return <Shell title="Not found" body="This page or record does not exist." to={profile ? homeRouteFor(profile.role) : '/login'} action="Go to my home page" />
}
