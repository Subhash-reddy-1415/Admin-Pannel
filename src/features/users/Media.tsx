import { useEffect, useState } from 'react'
import { Eye, EyeOff, FileText, X } from 'lucide-react'
import { api } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { StatusBadge } from '@/components/StatusBadge'
import { useAuth } from '@/features/auth/AuthProvider'

export const fetchUrl = (userId: string, mediaId: string) => api<{ url: string }>('GET', `/users/${userId}/media/${mediaId}/url`)

/** Photos stay hidden until opened. The signed link is fetched on demand and dropped when hidden again. */
export function PhotoTile({ userId, id, label, moderation }: { userId: string; id: string; label: string; moderation: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function show() {
    setBusy(true); setError(null)
    try { setUrl((await fetchUrl(userId, id)).url) } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <figure className="w-56">
      <div className="grid aspect-[3/2] place-items-center overflow-hidden rounded-control border border-border bg-background">
        {url ? <img src={url} alt={label} className="size-full object-cover" /> : <p className="flex items-center gap-1 text-muted"><EyeOff size={16} aria-hidden /> Hidden</p>}
      </div>
      <figcaption className="mt-2 flex items-center justify-between gap-2">
        <span className="flex flex-col"><span className="font-medium">{label}</span>{moderation === 'pending' ? <StatusBadge tone="warning">Waiting for review</StatusBadge> : moderation === 'rejected' ? <StatusBadge tone="destructive">Removed</StatusBadge> : <StatusBadge tone="success">Approved</StatusBadge>}</span>
        {url
          ? <button onClick={() => setUrl(null)} className="inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px]"><EyeOff size={14} aria-hidden /> Hide</button>
          : <button onClick={() => void show()} disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px] disabled:opacity-60"><Eye size={14} aria-hidden /> {busy ? 'Opening…' : 'Show photo'}</button>}
      </figcaption>
      {error && <p role="alert" className="mt-1 text-[12px] text-destructive">{error}</p>}
    </figure>
  )
}

/** Fetches the signed link only when shown, and overlays the viewer's staff ID so a leaked screenshot can be traced. */
export function WatermarkedImage({ userId, docId, title }: { userId: string; docId: string; title: string }) {
  const { profile } = useAuth()
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    fetchUrl(userId, docId).then((r) => { if (live) setUrl(r.url) }).catch((e) => { if (live) setError(errorMessage(e)) })
    return () => { live = false }
  }, [userId, docId])
  const mark = `Viewed by staff ${profile?.id ?? ''}`
  return (
    <div className="relative overflow-hidden rounded-control border border-border bg-background" onContextMenu={(e) => e.preventDefault()}>
      {!url && !error && <p role="status" className="grid h-64 place-items-center text-muted">Opening securely…</p>}
      {error && <p role="alert" className="grid h-64 place-items-center px-4 text-center text-destructive">{error}</p>}
      {url && <img src={url} alt={title} draggable={false} className="block w-full" />}
      {url && (
        <div aria-hidden className="pointer-events-none absolute inset-0 grid -rotate-[20deg] scale-150 select-none grid-cols-3 content-around gap-8 text-center text-[14px] font-semibold text-white/40 mix-blend-difference">
          {Array.from({ length: 18 }, (_, i) => <span key={i}>{mark}</span>)}
        </div>
      )}
    </div>
  )
}

/** ID documents open in a dialog. */
export function DocumentViewer({ userId, docId, title, onClose }: { userId: string; docId: string; title: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="doc-title" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <div className="w-full max-w-2xl rounded-card border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between"><h2 id="doc-title" className="text-[16px] font-semibold">{title}</h2><button onClick={onClose} aria-label="Close" className="rounded-control p-1"><X size={18} /></button></div>
        <WatermarkedImage userId={userId} docId={docId} title={title} />
        <p className="mt-3 flex items-center gap-2 text-[12px] text-muted"><FileText size={14} aria-hidden /> The mark shows your staff ID. This view is not stored and the link expires in 5 minutes.</p>
      </div>
    </div>
  )
}
