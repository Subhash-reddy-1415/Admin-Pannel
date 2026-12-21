import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { useListParams } from '@/lib/useListParams'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls, primaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { ItemCard } from './ItemCard'
import { TYPE_LABEL, type ModerationItem } from './types'

const PER_PAGE = 12
const REASONS: Record<string, string[]> = {
  photo: ['Not a clear photo of you', 'Inappropriate', 'Contains contact details', 'Not your own photo', 'Other'],
  bio: ['Contains contact details', 'Inappropriate language', 'Promotional content', 'Other'],
  fake_flag: ['Photos are not genuine', 'Details contradict each other', 'Reused identity', 'Other'],
}
const WHAT = { photo: 'photo', bio: 'bio', fake_flag: 'profile flag' } as const
type Result = { id: string; ok: boolean; error?: string }

/** Oldest first. Photos stay hidden until opened, and a photo must be opened before it can be picked for bulk approval. */
export function ModerationPage() {
  const qc = useQueryClient()
  const lp = useListParams('submitted_at', ['type'], { searchInUrl: false })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [opened, setOpened] = useState<Set<string>>(new Set())
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<ModerationItem | null>(null)
  const [code, setCode] = useState('')
  const [bulk, setBulk] = useState(false)

  const query = useQuery({
    queryKey: ['moderation', lp.page, lp.filters.type],
    queryFn: () => api<Page<ModerationItem>>('GET', `/moderation/items${qs({ page: lp.page, page_size: PER_PAGE, sort: lp.sort, type: lp.filters.type })}`),
    refetchInterval: 30_000,
  })
  const items = query.data?.items ?? []
  const total = query.data?.total ?? 0
  const chosen = items.filter((i) => selected.has(i.id))
  const selectable = (i: ModerationItem) => i.type !== 'fake_flag' && (i.type !== 'photo' || opened.has(i.id))

  const refresh = (userIds: string[]) => Promise.all([
    qc.invalidateQueries({ queryKey: ['moderation'] }), qc.invalidateQueries({ queryKey: ['audit'] }),
    ...userIds.map((id) => qc.invalidateQueries({ queryKey: ['user', id] })),
  ])
  async function send(list: ModerationItem[], decision: 'approve' | 'reject', extra: Record<string, unknown> = {}) {
    const { results } = await api<{ results: Result[] }>('POST', '/moderation/decisions', { ids: list.map((i) => i.id), decision, ...extra })
    const ok = results.filter((r) => r.ok), bad = results.filter((r) => !r.ok)
    setSelected((s) => { const n = new Set(s); results.forEach((r) => n.delete(r.id)); return n })
    const verb = decision === 'approve' ? 'Approved' : 'Rejected'
    setNotice(ok.length === 0 ? null : list.length === 1 ? `${verb} ${list[0]!.user.name}'s ${WHAT[list[0]!.type]}.` : `${verb} ${ok.length} items.`)
    setError(bad.length ? `${bad.length} could not be ${decision === 'approve' ? 'approved' : 'rejected'}: ${bad[0]!.error}` : null)
    await refresh(list.map((i) => i.user.id))
  }
  async function approveOne(i: ModerationItem) {
    setBusy(i.id); setError(null); setNotice(null)
    try { await send([i], 'approve') } catch (e) { setError(errorMessage(e)); await refresh([]) } finally { setBusy(null) }
  }
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const eligible = items.filter(selectable)

  return (
    <section>
      <PageHeader title="Content moderation" description="Review new photos and bio text, and profiles flagged as possibly fake. Photos stay hidden until you open them." />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="w-56"><Field id="mod-type" label="Show"><select id="mod-type" value={lp.filters.type} onChange={(e) => lp.update({ type: e.target.value })} className={inputCls}><option value="">Everything</option>{(Object.keys(TYPE_LABEL) as (keyof typeof TYPE_LABEL)[]).map((t) => <option key={t} value={t}>{t === 'fake_flag' ? 'Fake-profile flags' : t === 'bio' ? 'Bio text' : 'Photos'}</option>)}</select></Field></div>
        <p role="status" className="text-muted"><strong className="text-foreground">{total}</strong> waiting. Refreshes every 30 seconds.</p>
      </div>

      {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}
      {error && <p role="alert" className="mb-4 rounded-control border border-destructive p-3 text-destructive">{error}</p>}

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-control border border-border bg-card p-3">
        <button onClick={() => setSelected(new Set(eligible.map((i) => i.id)))} disabled={eligible.length === 0} className="h-9 rounded-control border border-border px-3 disabled:opacity-50">Select all reviewed</button>
        <button onClick={() => setSelected(new Set())} disabled={chosen.length === 0} className="h-9 rounded-control border border-border px-3 disabled:opacity-50">Clear</button>
        <button onClick={() => setBulk(true)} disabled={chosen.length === 0} className={`${primaryBtn} h-9`}>Approve selected ({chosen.length})</button>
        <p className="text-[12px] text-muted">Photos need to be opened first. Flags and rejections are decided one at a time.</p>
      </div>

      {query.isLoading && <p role="status" className="text-muted">Loading…</p>}
      {!!query.error && <div role="alert"><p className="mb-2 text-destructive">{errorMessage(query.error)}</p><button onClick={() => void query.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></div>}
      {!query.isLoading && !query.error && items.length === 0 && <p className="rounded-card border border-border bg-card p-6 text-center text-muted">Nothing is waiting for review.</p>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((i) => (
          <ItemCard key={i.id} item={i} opened={opened.has(i.id)} onOpened={() => setOpened((s) => new Set(s).add(i.id))} selected={selected.has(i.id)} onToggle={() => toggle(i.id)}
            busy={busy === i.id} onApprove={() => void approveOne(i)} onReject={() => { setCode(''); setRejecting(i) }} />
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between text-[12px] text-muted">
        <span>{total === 0 ? 'No results' : `Showing ${(lp.page - 1) * PER_PAGE + 1}–${Math.min(total, lp.page * PER_PAGE)} of ${total}`}</span>
        <div className="flex gap-2">
          <button disabled={lp.page <= 1} onClick={() => lp.setPage(lp.page - 1)} className="h-8 rounded-control border border-border px-3 text-foreground disabled:opacity-50">Previous</button>
          <button disabled={lp.page * PER_PAGE >= total} onClick={() => lp.setPage(lp.page + 1)} className="h-8 rounded-control border border-border px-3 text-foreground disabled:opacity-50">Next</button>
        </div>
      </div>

      {bulk && (
        <ConfirmDialog title={`Approve ${chosen.length} item${chosen.length === 1 ? '' : 's'}`} description="Each approval is saved in the audit log." confirmLabel="Approve all" reasonOptional onClose={() => setBulk(false)}
          onConfirm={async (v) => { await send(chosen, 'approve', v.reason ? { reason: v.reason } : {}); setBulk(false) }} />
      )}
      {rejecting && (
        <ConfirmDialog title={`Reject ${rejecting.user.name}'s ${WHAT[rejecting.type]}`}
          description={rejecting.type === 'fake_flag' ? 'The profile is confirmed as fake. The member must verify again.' : 'The member is told it was rejected and why, and asked to send a new one.'}
          confirmLabel={rejecting.type === 'fake_flag' ? 'Confirm fake' : 'Reject'} destructive onClose={() => setRejecting(null)}
          onConfirm={async (v) => { await send([rejecting], 'reject', { reason: v.reason, reason_code: code || undefined }); setRejecting(null) }}>
          <Field id="mod-code" label="Reason type" hint="The member sees this reason."><select id="mod-code" value={code} onChange={(e) => setCode(e.target.value)} className={inputCls}><option value="">Choose a reason</option>{REASONS[rejecting.type]!.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
        </ConfirmDialog>
      )}
    </section>
  )
}
