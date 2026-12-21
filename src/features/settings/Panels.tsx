import { useState } from 'react'
import { api, ApiError } from '@/lib/api-client'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls, primaryBtn } from '@/components/Field'
import { StatusBadge } from '@/components/StatusBadge'
import type { NumField, SettingsData } from './types'

/** Save a section with its version, so nobody silently overwrites someone else's change. */
async function save(section: string, version: number, body: Record<string, unknown>, onConflict: () => Promise<void>) {
  try { await api('PATCH', `/settings/${section}`, body, { ifMatch: String(version) }) }
  catch (e) { if (e instanceof ApiError && e.status === 409) await onConflict(); throw e }
}
type Done = (msg: string) => Promise<void>

export function FlagsPanel({ data, onDone, onConflict }: { data: SettingsData['flags']; onDone: Done; onConflict: () => Promise<void> }) {
  const [draft, setDraft] = useState<Record<string, boolean>>(() => Object.fromEntries(data.items.map((f) => [f.key, f.enabled])))
  const [asking, setAsking] = useState(false)
  const changed = data.items.filter((f) => draft[f.key] !== f.enabled)
  const critical = changed.some((f) => f.critical)
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-border rounded-card border border-border bg-card">
        {data.items.map((f) => (
          <li key={f.key} className="flex items-start justify-between gap-4 p-4">
            <div><p className="font-medium">{f.label}</p><p className="max-w-xl text-muted">{f.description}</p>{f.critical && <p className="mt-1 text-[12px] text-warning">Changing this needs a fresh authenticator code.</p>}</div>
            <label className="flex shrink-0 items-center gap-2"><input type="checkbox" role="switch" checked={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.checked })} aria-label={f.label} /> {draft[f.key] ? 'On' : 'Off'}</label>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-3"><button disabled={changed.length === 0} onClick={() => setAsking(true)} className={primaryBtn}>Review changes{changed.length ? ` (${changed.length})` : ''}</button>{changed.length === 0 && <span className="text-muted">No changes yet.</span>}</div>
      {asking && (
        <ConfirmDialog title="Change feature flags" confirmLabel="Save changes" requireTotp={critical} onClose={() => setAsking(false)}
          description={changed.map((f) => `${f.label}: ${f.enabled ? 'On' : 'Off'} to ${draft[f.key] ? 'On' : 'Off'}`).join('. ') + '.'}
          onConfirm={async (v) => { await save('flags', data.version, { changes: Object.fromEntries(changed.map((f) => [f.key, draft[f.key]])), ...v }, onConflict); setAsking(false); await onDone('Feature flags saved.') }} />
      )}
    </div>
  )
}

/** The weights must add up to exactly 100. The total is always visible and saving is blocked until it is. */
export function WeightsPanel({ data, onDone, onConflict }: { data: SettingsData['weights']; onDone: Done; onConflict: () => Promise<void> }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(data.items.map((f) => [f.key, String(f.value)])))
  const [asking, setAsking] = useState(false)
  const nums = data.items.map((f) => ({ f, n: Number(draft[f.key]) }))
  const valid = nums.every(({ n }) => Number.isInteger(n) && n >= 0 && n <= 100)
  const total = nums.reduce((a, { n }) => a + (Number.isFinite(n) ? n : 0), 0)
  const changed = nums.some(({ f, n }) => n !== f.value)
  const ok = valid && total === 100
  return (
    <div className="space-y-4">
      <div className="rounded-card border border-border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium">Total</p>
          {ok ? <StatusBadge tone="success">{`Total is 100%`}</StatusBadge> : <StatusBadge tone="destructive">{`Total is ${total}%. ${total < 100 ? `${100 - total} left to give` : `${total - 100} too many`}`}</StatusBadge>}
        </div>
        <div aria-hidden className="mb-4 flex h-2 overflow-hidden rounded-full bg-background">{nums.map(({ f, n }, i) => <span key={f.key} style={{ width: `${Math.min(100, Math.max(0, n || 0))}%`, opacity: 1 - i * 0.1 }} className={ok ? 'bg-success' : 'bg-warning'} />)}</div>
        <div className="grid gap-4 sm:grid-cols-2">
          {data.items.map((f) => (
            <Field key={f.key} id={`w-${f.key}`} label={f.label} hint={f.hint}>
              <div className="flex items-center gap-2"><input id={`w-${f.key}`} inputMode="numeric" value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} className={inputCls} aria-invalid={!valid} /><span className="text-muted">%</span></div>
            </Field>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={!ok || !changed} onClick={() => setAsking(true)} className={primaryBtn}>Save weights</button>
        {!ok && <span role="status" className="text-destructive">The weights must add up to exactly 100 before you can save.</span>}
        {ok && !changed && <span className="text-muted">No changes yet.</span>}
      </div>
      {asking && (
        <ConfirmDialog title="Change compatibility weights" confirmLabel="Save weights" onClose={() => setAsking(false)}
          description="New weights apply to match scores from now on. Everything still adds up to 100%."
          onConfirm={async (v) => { await save('weights', data.version, { values: Object.fromEntries(nums.map(({ f, n }) => [f.key, n])), ...v }, onConflict); setAsking(false); await onDone('Weights saved.') }}>
          {(e) => e.total ? <p role="alert" className="text-destructive">{e.total}</p> : null}
        </ConfirmDialog>
      )}
    </div>
  )
}

function NumberGroup({ title, items, draft, set }: { title: string; items: NumField[]; draft: Record<string, string>; set: (k: string, v: string) => void }) {
  return (
    <fieldset className="space-y-4 rounded-card border border-border bg-card p-4"><legend className="px-1 font-medium">{title}</legend>
      {items.map((f) => (
        <Field key={f.key} id={`n-${f.key}`} label={f.label} hint={`${f.hint}. ${f.min} to ${f.max}${f.unit ? ` ${f.unit}` : ''}.`}>
          <div className="flex items-center gap-2"><input id={`n-${f.key}`} inputMode="numeric" value={draft[f.key]} onChange={(e) => set(f.key, e.target.value)} className={`${inputCls} max-w-[8rem]`} />{f.unit && <span className="text-muted">{f.unit}</span>}</div>
        </Field>
      ))}
    </fieldset>
  )
}

/** Interest limits and upload limits: two groups, each saved on its own. */
export function LimitsPanel({ data, onDone, onConflict }: { data: Pick<SettingsData, 'interest' | 'uploads'>; onDone: Done; onConflict: () => Promise<void> }) {
  const init = (items: NumField[]) => Object.fromEntries(items.map((f) => [f.key, String(f.value)]))
  const [interest, setInterest] = useState(() => init(data.interest.items))
  const [uploads, setUploads] = useState(() => init(data.uploads.items))
  const [types, setTypes] = useState<string[]>(data.uploads.photo_types.value)
  const [asking, setAsking] = useState<'interest' | 'uploads' | null>(null)
  const iChanged = data.interest.items.some((f) => Number(interest[f.key]) !== f.value)
  const uChanged = data.uploads.items.some((f) => Number(uploads[f.key]) !== f.value) || [...types].sort().join() !== [...data.uploads.photo_types.value].sort().join()
  const nums = (items: NumField[], d: Record<string, string>) => Object.fromEntries(items.map((f) => [f.key, d[f.key] === '' ? NaN : Number(d[f.key])]))
  const errors = (e: Record<string, string>) => Object.keys(e).length ? <ul role="alert" className="list-inside list-disc text-[12px] text-destructive">{Object.entries(e).filter(([k]) => k !== 'reason' && k !== 'totp').map(([k, v]) => <li key={k}>{[...data.interest.items, ...data.uploads.items].find((f) => f.key === k)?.label ?? k}: {v}</li>)}</ul> : null
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <NumberGroup title="Interest limits" items={data.interest.items} draft={interest} set={(k, v) => setInterest({ ...interest, [k]: v })} />
        <button disabled={!iChanged} onClick={() => setAsking('interest')} className={primaryBtn}>Save interest limits</button>
      </div>
      <div className="space-y-3">
        <NumberGroup title="Upload limits" items={data.uploads.items} draft={uploads} set={(k, v) => setUploads({ ...uploads, [k]: v })} />
        <fieldset className="rounded-card border border-border bg-card p-4"><legend className="px-1 font-medium">Photo types allowed</legend>
          <div className="flex flex-wrap gap-4">{data.uploads.photo_types.options.map((t) => <label key={t} className="flex items-center gap-2"><input type="checkbox" checked={types.includes(t)} onChange={(e) => setTypes(e.target.checked ? [...types, t] : types.filter((x) => x !== t))} /> {t}</label>)}</div>
          {types.length === 0 && <p role="alert" className="mt-2 text-[12px] text-destructive">Allow at least one type.</p>}
        </fieldset>
        <button disabled={!uChanged || types.length === 0} onClick={() => setAsking('uploads')} className={primaryBtn}>Save upload limits</button>
      </div>
      {asking === 'interest' && (
        <ConfirmDialog title="Change interest limits" confirmLabel="Save" onClose={() => setAsking(null)} description="Applies to members straight away."
          onConfirm={async (v) => { await save('interest', data.interest.version, { values: nums(data.interest.items, interest), ...v }, onConflict); setAsking(null); await onDone('Interest limits saved.') }}>
          {(e) => errors(e)}
        </ConfirmDialog>
      )}
      {asking === 'uploads' && (
        <ConfirmDialog title="Change upload limits" confirmLabel="Save" onClose={() => setAsking(null)} description="Applies to new uploads. Files members already uploaded are not changed."
          onConfirm={async (v) => { await save('uploads', data.uploads.version, { values: nums(data.uploads.items, uploads), photo_types: types, ...v }, onConflict); setAsking(null); await onDone('Upload limits saved.') }}>
          {(e) => errors(e)}
        </ConfirmDialog>
      )}
    </div>
  )
}
