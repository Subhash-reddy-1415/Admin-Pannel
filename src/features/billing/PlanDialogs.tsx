import { useRef, useState } from 'react'
import { api, ApiError, newIdempotencyKey } from '@/lib/api-client'
import { formatINR } from '@/lib/format'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls, secondaryBtn } from '@/components/Field'
import type { PlanRow } from './types'

const invalid = (details: Record<string, string>) => new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', details) // shown next to the field by the dialog

/** Create or edit a plan. Edits carry If-Match so nobody silently overwrites someone else's change. */
export function PlanFormDialog({ plan, onClose, onSaved, onConflict }: { plan?: PlanRow; onClose: () => void; onSaved: (msg: string) => Promise<void>; onConflict: () => Promise<void> }) {
  const [f, setF] = useState({
    name: plan?.name ?? '', description: plan?.description ?? '', price: plan ? String(plan.price_inr) : '', months: String(plan?.duration_months ?? 3),
    interests: String(plan?.limits.interests_per_day ?? 50), contacts: String(plan?.limits.contact_views_per_month ?? 40), boosts: String(plan?.limits.boosts_per_month ?? 0),
  })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const priceChanged = !!plan && Number(f.price) !== plan.price_inr
  const idem = useRef(newIdempotencyKey())

  async function save(v: { reason: string }) {
    const miss: Record<string, string> = {}
    if (f.name.trim().length < 2) miss.name = 'Enter a plan name'
    if (!f.price) miss.price_inr = 'Enter a price'
    if (Object.keys(miss).length) throw invalid(miss)
    const body = { name: f.name, description: f.description, price_inr: Number(f.price), duration_months: Number(f.months), limits: { interests_per_day: Number(f.interests), contact_views_per_month: Number(f.contacts), boosts_per_month: Number(f.boosts) }, reason: v.reason || undefined }
    try {
      if (plan) await api('PATCH', `/plans/${plan.id}`, body, { ifMatch: String(plan.version) })
      else await api('POST', '/plans', body, { idempotencyKey: idem.current })
    } catch (e) { if (e instanceof ApiError && e.status === 409) await onConflict(); throw e }
    await onSaved(plan ? `Saved ${f.name}.` : `Created ${f.name}.`)
  }

  return (
    <ConfirmDialog title={plan ? `Edit ${plan.name}` : 'New plan'} confirmLabel={plan ? 'Save changes' : 'Create plan'} onClose={onClose} onConfirm={save}
      description={priceChanged ? `Members who already have this plan keep the price they paid. The new price applies to new purchases only.${plan!.active_subscribers ? ` ${plan!.active_subscribers} members are unaffected.` : ''}` : undefined}
      reasonOptional={!priceChanged} reasonLabel={priceChanged ? 'Reason for the price change' : 'Note'} reasonHint="Saved in the audit log.">
      {(e) => (
        <>
          <Field id="pl-name" label="Name" error={e.name}><input id="pl-name" value={f.name} onChange={set('name')} className={inputCls} /></Field>
          <Field id="pl-desc" label="Short description" error={e.description}><input id="pl-desc" value={f.description} onChange={set('description')} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="pl-price" label="Price (₹)" error={e.price_inr}><input id="pl-price" inputMode="numeric" value={f.price} onChange={set('price')} className={inputCls} /></Field>
            <Field id="pl-months" label="Length" error={e.duration_months}><select id="pl-months" value={f.months} onChange={set('months')} className={inputCls}>{[1, 3, 6, 12].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'month' : 'months'}</option>)}</select></Field>
          </div>
          <fieldset className="space-y-3 rounded-control border border-border p-3">
            <legend className="px-1 text-[12px] text-muted">Limits</legend>
            <Field id="pl-int" label="Interests per day" error={e.interests_per_day}><input id="pl-int" inputMode="numeric" value={f.interests} onChange={set('interests')} className={inputCls} /></Field>
            <Field id="pl-con" label="Contact views per month" error={e.contact_views_per_month}><input id="pl-con" inputMode="numeric" value={f.contacts} onChange={set('contacts')} className={inputCls} /></Field>
            <Field id="pl-boo" label="Profile boosts per month" error={e.boosts_per_month}><input id="pl-boo" inputMode="numeric" value={f.boosts} onChange={set('boosts')} className={inputCls} /></Field>
          </fieldset>
        </>
      )}
    </ConfirmDialog>
  )
}

/** Give a member a plan without payment. Find the member first so the right person is chosen. */
export function GrantDialog({ plans, onClose, onSaved }: { plans: PlanRow[]; onClose: () => void; onSaved: (msg: string) => Promise<void> }) {
  const [memberId, setMemberId] = useState('')
  const [planId, setPlanId] = useState('')
  const [found, setFound] = useState<{ id: string; name: string; status: string; plan: string } | 'none' | null>(null)
  const [looking, setLooking] = useState(false)
  const idem = useRef(newIdempotencyKey())

  async function find() {
    setLooking(true); setFound(null)
    try { const u = await api<{ id: string; name: string; status: string; plan: string }>('GET', `/users/${encodeURIComponent(memberId.trim())}`); setFound(u) }
    catch (e) { if (e instanceof ApiError && e.status === 404) setFound('none'); else setFound('none') } finally { setLooking(false) }
  }
  const chosen = plans.find((p) => p.id === planId)

  return (
    <ConfirmDialog title="Grant a plan" description="Gives the member a plan for free. Use it for goodwill or fixing a problem, and say why." confirmLabel="Grant plan" onClose={onClose}
      onConfirm={async (v) => {
        const miss: Record<string, string> = {}
        if (!found || found === 'none') miss.user_id = 'Find the member first'
        if (!planId) miss.plan_id = 'Choose a plan'
        if (Object.keys(miss).length) throw invalid(miss)
        const m = found as { id: string; name: string }
        await api('POST', '/subscriptions', { user_id: m.id, plan_id: planId, reason: v.reason }, { idempotencyKey: idem.current })
        await onSaved(`Granted ${chosen?.name} to ${m.name}.`)
      }}>
      {(e) => (
        <>
          <Field id="gr-id" label="Member ID" error={e.user_id} hint="For example U-10412. You can copy it from the Users list.">
            <div className="flex gap-2"><input id="gr-id" value={memberId} onChange={(ev) => { setMemberId(ev.target.value); setFound(null) }} className={inputCls} /><button type="button" onClick={() => void find()} disabled={!memberId.trim() || looking} className={`${secondaryBtn} shrink-0`}>{looking ? 'Finding…' : 'Find'}</button></div>
          </Field>
          {found === 'none' && <p role="alert" className="text-destructive">No member with that ID.</p>}
          {found && found !== 'none' && <p role="status" className="rounded-control border border-border p-3">{found.name} ({found.id}), currently on the {found.plan} plan, account {found.status}.</p>}
          <Field id="gr-plan" label="Plan" error={e.plan_id}>
            <select id="gr-plan" value={planId} onChange={(ev) => setPlanId(ev.target.value)} className={inputCls}><option value="">Choose a plan</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.duration_months} {p.duration_months === 1 ? 'month' : 'months'}, normally {formatINR(p.price_inr)})</option>)}</select>
          </Field>
        </>
      )}
    </ConfirmDialog>
  )
}
