import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, ApiError, newIdempotencyKey } from '@/lib/api-client'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls } from '@/components/Field'
import { MessagePreview } from './MessagePreview'
import { PUSH_MAX, type AnnouncementItem, type Audience, type Channel, type Estimate } from './types'

const invalid = (details: Record<string, string>) => new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', details) // shown next to the field by the dialog

/** Create or edit a draft. The estimate counts members after their own notification settings. */
export function AnnouncementForm({ draft, onClose, onSaved, onConflict }: { draft?: AnnouncementItem; onClose: () => void; onSaved: (msg: string, id: string) => Promise<void>; onConflict: () => Promise<void> }) {
  const [title, setTitle] = useState(draft?.title ?? '')
  const [body, setBody] = useState(draft?.body ?? '')
  const [channels, setChannels] = useState<Channel[]>(draft?.channels ?? ['push', 'email'])
  const [aud, setAud] = useState<Audience>(draft?.audience ?? { plan: 'all', verification: 'any', city: '' })
  const idem = useRef(newIdempotencyKey())
  const options = useQuery({ queryKey: ['announcement-options'], queryFn: () => api<{ cities: string[] }>('GET', '/announcements/options') })
  const est = useQuery({ queryKey: ['announcement-estimate', aud, channels], queryFn: () => api<Estimate>('POST', '/announcements/preview', { audience: aud, channels }) })
  const toggle = (c: Channel) => setChannels(channels.includes(c) ? channels.filter((x) => x !== c) : [...channels, c])
  const over = channels.includes('push') && body.length > PUSH_MAX

  async function save(v: { reason: string }) {
    void v
    const miss: Record<string, string> = {}
    if (channels.length === 0) miss.channels = 'Choose push, email or both'
    if (Object.keys(miss).length) throw invalid(miss)
    const payload = { title, body, channels, audience: aud }
    let saved: AnnouncementItem
    try { saved = draft ? await api<AnnouncementItem>('PATCH', `/announcements/${draft.id}`, payload, { ifMatch: String(draft.version) }) : await api<AnnouncementItem>('POST', '/announcements', payload, { idempotencyKey: idem.current }) }
    catch (e) { if (e instanceof ApiError && e.status === 409) await onConflict(); throw e }
    await onSaved(draft ? 'Draft saved.' : 'Draft created. Preview it, then schedule it.', saved.id)
  }

  const sel = (id: string, label: string, value: string, set: (v: string) => void, opts: [string, string][], err?: string) => (
    <Field id={id} label={label} error={err}><select id={id} value={value} onChange={(e) => set(e.target.value)} className={inputCls}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
  )

  return (
    <ConfirmDialog title={draft ? 'Edit draft' : 'New announcement'} confirmLabel="Save draft" reasonOptional onClose={onClose} onConfirm={save} description="Saving does not send anything. You schedule it afterwards, and there is always time to cancel.">
      {(e) => (
        <>
          <Field id="an-title" label="Title" error={e.title} hint="Used as the push title and the email subject."><input id="an-title" value={title} onChange={(ev) => setTitle(ev.target.value)} className={inputCls} /></Field>
          <Field id="an-body" label="Message" error={e.body} hint={channels.includes('push') ? `${body.length} of ${PUSH_MAX} characters for push` : `${body.length} characters`}>
            <textarea id="an-body" rows={4} value={body} onChange={(ev) => setBody(ev.target.value)} aria-invalid={over} className={`${inputCls} h-auto py-2`} />
          </Field>
          <fieldset><legend className="mb-1 font-medium">Send as</legend>
            <div className="flex gap-4"><label className="flex items-center gap-2"><input type="checkbox" checked={channels.includes('push')} onChange={() => toggle('push')} /> Push notification</label><label className="flex items-center gap-2"><input type="checkbox" checked={channels.includes('email')} onChange={() => toggle('email')} /> Email</label></div>
            {e.channels && <p role="alert" className="mt-1 text-[12px] text-destructive">{e.channels}</p>}
          </fieldset>
          <fieldset className="space-y-3 rounded-control border border-border p-3"><legend className="px-1 text-[12px] text-muted">Who gets it</legend>
            {sel('an-plan', 'Plan', aud.plan, (v) => setAud({ ...aud, plan: v as Audience['plan'] }), [['all', 'All members'], ['free', 'Free members'], ['premium', 'Premium members']], e.plan)}
            {sel('an-ver', 'Verification', aud.verification, (v) => setAud({ ...aud, verification: v as Audience['verification'] }), [['any', 'Any'], ['verified', 'Verified only'], ['unverified', 'Not verified only']], e.verification)}
            {sel('an-city', 'City', aud.city, (v) => setAud({ ...aud, city: v }), [['', 'Any city'], ...(options.data?.cities ?? []).map((c): [string, string] => [c, c])], e.city)}
            <p role="status" className="text-[12px] text-muted">
              {est.isLoading ? 'Counting…' : est.data ? <>About <strong className="text-foreground">{est.data.audience_total}</strong> active members match. {channels.includes('push') && <>Push: {est.data.push.recipients} will get it, {est.data.push.skipped} skipped because they turned push off. </>}{channels.includes('email') && <>Email: {est.data.email.recipients} will get it, {est.data.email.skipped} skipped because they turned email off.</>}</> : 'Could not count the audience.'}
            </p>
            <p className="text-[12px] text-muted">Banned, suspended and deleted accounts never receive announcements.</p>
          </fieldset>
          <div><p className="mb-1 font-medium">Preview</p><MessagePreview title={title} body={body} channels={channels} /></div>
        </>
      )}
    </ConfirmDialog>
  )
}
