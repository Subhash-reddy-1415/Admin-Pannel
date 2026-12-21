import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Eye, EyeOff, FileText, Image, ShieldAlert, X } from 'lucide-react'
import { errorMessage } from '@/lib/errors'
import { formatWaiting } from '@/lib/format'
import { fetchUrl } from '@/features/users/Media'
import { TYPE_LABEL, type ModerationItem } from './types'

const ICON = { photo: Image, bio: FileText, fake_flag: ShieldAlert } as const

/** Images stay blurred (hidden) until opened. The signed link is fetched on demand and dropped when hidden again. */
function BlurredPhoto({ userId, mediaId, label, onOpened }: { userId: string; mediaId: string; label: string; onOpened: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function show() {
    setBusy(true); setError(null)
    try { setUrl((await fetchUrl(userId, mediaId)).url); onOpened() } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <div>
      <div className="grid aspect-[3/2] place-items-center overflow-hidden rounded-control border border-border bg-background">
        {url ? <img src={url} alt={label} className="size-full object-cover" /> : <p className="flex items-center gap-1 text-muted"><EyeOff size={16} aria-hidden /> Hidden until opened</p>}
      </div>
      <div className="mt-2">
        {url
          ? <button onClick={() => setUrl(null)} className="inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px]"><EyeOff size={14} aria-hidden /> Hide</button>
          : <button onClick={() => void show()} disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px] disabled:opacity-60"><Eye size={14} aria-hidden /> {busy ? 'Opening…' : 'Show photo'}</button>}
      </div>
      {error && <p role="alert" className="mt-1 text-[12px] text-destructive">{error}</p>}
    </div>
  )
}

export function ItemCard({ item, opened, onOpened, selected, onToggle, onApprove, onReject, busy }: {
  item: ModerationItem; opened: boolean; onOpened: () => void; selected: boolean; onToggle: () => void
  onApprove: () => void; onReject: () => void; busy: boolean
}) {
  const Icon = ICON[item.type]
  const flag = item.type === 'fake_flag'
  const canSelect = !flag && (item.type !== 'photo' || opened) // photos must be opened before they can be picked for bulk approval
  const btn = 'inline-flex h-9 items-center gap-1 rounded-control px-3 font-medium disabled:opacity-60'
  return (
    <article className="flex flex-col gap-3 rounded-card border border-border bg-card p-4">
      <header className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1 font-medium"><Icon size={16} aria-hidden /> {TYPE_LABEL[item.type]}</p>
          <p className="text-[12px] text-muted">Waiting {formatWaiting(item.submitted_at)}</p>
        </div>
        {!flag && (
          <label className={`flex items-center gap-2 text-[12px] ${canSelect ? '' : 'text-muted'}`}>
            <input type="checkbox" checked={selected} disabled={!canSelect} onChange={onToggle} aria-label={`Select ${TYPE_LABEL[item.type]} from ${item.user.name}`} />
            {canSelect ? 'Select' : 'Open to select'}
          </label>
        )}
      </header>
      <p className="leading-tight"><Link to={`/users/${item.user.id}`} className="font-medium text-primary underline">{item.user.name}</Link><span className="block text-[12px] text-muted">{item.user.id}, {item.user.age}, {item.user.city}</span></p>
      {item.photo && <BlurredPhoto userId={item.user.id} mediaId={item.photo.media_id} label={item.photo.label} onOpened={onOpened} />}
      {/* Member text is always shown as plain text, never as HTML */}
      {item.bio && <p className="rounded-control border border-border bg-background p-3">{item.bio.text}</p>}
      {item.signals && (
        <div><p className="mb-1 text-[12px] text-muted">Why it was flagged</p><ul className="list-inside list-disc">{item.signals.map((s) => <li key={s}>{s}</li>)}</ul></div>
      )}
      <footer className="mt-auto flex flex-wrap gap-2">
        <button onClick={onApprove} disabled={busy} className={`${btn} bg-success text-background`}><Check size={16} aria-hidden /> {flag ? 'Looks genuine' : 'Approve'}</button>
        <button onClick={onReject} disabled={busy} className={`${btn} border border-border text-destructive`}><X size={16} aria-hidden /> {flag ? 'Confirm fake' : 'Reject'}</button>
      </footer>
    </article>
  )
}
