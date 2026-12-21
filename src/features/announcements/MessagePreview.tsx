import { Bell, Mail } from 'lucide-react'
import type { Channel } from './types'

/** What the member will see. The text is shown exactly as typed, never as HTML. */
export function MessagePreview({ title, body, channels }: { title: string; body: string; channels: Channel[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {channels.includes('push') && (
        <figure className="rounded-card border border-border bg-background p-3">
          <figcaption className="mb-2 flex items-center gap-1 text-[12px] text-muted"><Bell size={12} aria-hidden /> Push notification</figcaption>
          <p className="font-medium">{title || 'Title'}</p><p className="text-muted">{body || 'Message'}</p>
        </figure>
      )}
      {channels.includes('email') && (
        <figure className="rounded-card border border-border bg-background p-3">
          <figcaption className="mb-2 flex items-center gap-1 text-[12px] text-muted"><Mail size={12} aria-hidden /> Email</figcaption>
          <p className="mb-1 text-[12px] text-muted">Subject: {title || 'Title'}</p><p className="whitespace-pre-wrap">{body || 'Message'}</p>
        </figure>
      )}
    </div>
  )
}
