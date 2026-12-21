import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, ApiError, newIdempotencyKey, type Page } from '@/lib/api-client'
import { contrastWithWhite, MIN_TEXT_CONTRAST } from '@/lib/contrast'
import { ROLE_LABEL, type Role } from '@/lib/permissions'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls } from '@/components/Field'
import { StatusBadge } from '@/components/StatusBadge'
import type { TenantRow } from './types'

const HEX = /^#[0-9a-fA-F]{6}$/

/** A small preview of what members of this tenant will see. White text on the colour must stay readable. */
function BrandPreview({ name, color, tagline }: { name: string; color: string; tagline: string }) {
  const ratio = contrastWithWhite(color), ok = ratio >= MIN_TEXT_CONTRAST
  return (
    <div>
      <div className="rounded-control p-4" style={{ background: HEX.test(color) ? color : '#999999', color: '#FFFFFF' }}>
        <p className="font-semibold">{name || 'Display name'}</p><p className="text-[12px] opacity-90">{tagline || 'Tagline'}</p>
      </div>
      <p className="mt-2" role="status">{!HEX.test(color) ? <StatusBadge tone="warning">Enter a six digit colour</StatusBadge> : ok ? <StatusBadge tone="success">{`Readable: contrast ${ratio.toFixed(1)} to 1`}</StatusBadge> : <StatusBadge tone="destructive">{`Too light for white text: contrast ${ratio.toFixed(1)} to 1, needs ${MIN_TEXT_CONTRAST}`}</StatusBadge>}</p>
    </div>
  )
}

/** Create or edit a tenant. Edits carry If-Match so nobody silently overwrites someone else's change. */
export function TenantFormDialog({ tenant, onClose, onDone, onConflict }: { tenant?: TenantRow; onClose: () => void; onDone: (msg: string) => Promise<void>; onConflict: () => Promise<void> }) {
  const [name, setName] = useState(tenant?.name ?? '')
  const [display, setDisplay] = useState(tenant?.branding.display_name ?? '')
  const [color, setColor] = useState(tenant?.branding.primary_color ?? '#1B5E7A')
  const [tagline, setTagline] = useState(tenant?.branding.tagline ?? '')
  const idem = useRef(newIdempotencyKey()) // one key per dialog, so a retry never creates two tenants
  return (
    <ConfirmDialog title={tenant ? `Edit ${tenant.name}` : 'New tenant'} confirmLabel={tenant ? 'Save changes' : 'Create tenant'} reasonOptional reasonLabel="Note" onClose={onClose}
      onConfirm={async () => {
        const body = { name, display_name: display, primary_color: color, tagline }
        try { if (tenant) await api('PATCH', `/tenants/${tenant.id}`, body, { ifMatch: String(tenant.version) }); else await api('POST', '/tenants', body, { idempotencyKey: idem.current }) }
        catch (e) { if (e instanceof ApiError && e.status === 409) await onConflict(); throw e }
        await onDone(tenant ? `Saved ${name}.` : `Created ${name}. Invite or assign a Tenant Moderator next.`)
      }}>
      {(e) => (
        <>
          <Field id="tn-name" label="Tenant name" error={e.name} hint="Shown to staff."><input id="tn-name" value={name} onChange={(ev) => setName(ev.target.value)} className={inputCls} /></Field>
          <Field id="tn-display" label="Name members see" error={e.display_name} hint="Leave empty to use the tenant name."><input id="tn-display" value={display} onChange={(ev) => setDisplay(ev.target.value)} className={inputCls} /></Field>
          <Field id="tn-color" label="Main colour" error={e.primary_color} hint="Used for buttons and headings. White text sits on it, so it must be dark enough.">
            <div className="flex items-center gap-2"><input type="color" aria-label="Pick a colour" value={HEX.test(color) ? color : '#000000'} onChange={(ev) => setColor(ev.target.value.toUpperCase())} className="h-11 w-14 rounded-control border border-border bg-card p-1" /><input id="tn-color" value={color} onChange={(ev) => setColor(ev.target.value)} className={`${inputCls} max-w-[10rem]`} /></div>
          </Field>
          <Field id="tn-tag" label="Tagline" error={e.tagline}><input id="tn-tag" value={tagline} onChange={(ev) => setTagline(ev.target.value)} className={inputCls} /></Field>
          <div><p className="mb-1 font-medium">Preview</p><BrandPreview name={display || name} color={color} tagline={tagline} /></div>
        </>
      )}
    </ConfirmDialog>
  )
}
/** Make an existing staff member a Tenant Moderator of this tenant. That is a role change, so it needs a fresh code. */
export function AssignDialog({ tenant, onClose, onDone, onConflict }: { tenant: TenantRow; onClose: () => void; onDone: (msg: string) => Promise<void>; onConflict: () => Promise<void> }) {
  const [staffId, setStaffId] = useState('')
  const people = useQuery({ queryKey: ['staff-assignable'], queryFn: () => api<Page<{ id: string; name: string; role: Role; tenant: { name: string } | null }>>('GET', '/staff?status=active&page_size=100&sort=name') })
  const choices = (people.data?.items ?? []).filter((p) => p.role !== 'superadmin' && !tenant.moderators.some((m) => m.id === p.id))
  const chosen = choices.find((p) => p.id === staffId)
  return (
    <ConfirmDialog title={`Assign a moderator to ${tenant.name}`} confirmLabel="Assign" requireTotp onClose={onClose}
      description="They will only see this tenant's members and records. If they are already a Tenant Moderator elsewhere, they move here. To remove someone's access, disable their account in Staff."
      onConfirm={async (v) => {
        if (!staffId) throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', { staff_id: 'Choose a staff member' })
        try { await api('POST', `/tenants/${tenant.id}/moderators`, { staff_id: staffId, ...v }) }
        catch (e) { if (e instanceof ApiError && e.status === 409) await onConflict(); throw e }
        await onDone(`${chosen?.name ?? 'The staff member'} is now a Tenant Moderator of ${tenant.name}.`)
      }}>
      {(e) => <Field id="as-staff" label="Staff member" error={e.staff_id} hint="Need someone new? Invite them in Staff and choose Tenant Moderator.">
        <select id="as-staff" value={staffId} onChange={(ev) => setStaffId(ev.target.value)} className={inputCls}><option value="">Choose</option>{choices.map((p) => <option key={p.id} value={p.id}>{p.name} ({ROLE_LABEL[p.role]}{p.tenant ? `, ${p.tenant.name}` : ''})</option>)}</select>
      </Field>}
    </ConfirmDialog>
  )
}

export function StatusDialog({ tenant, mode, onClose, onDone, onConflict }: { tenant: TenantRow; mode: 'suspend' | 'reactivate'; onClose: () => void; onDone: (msg: string) => Promise<void>; onConflict: () => Promise<void> }) {
  return (
    <ConfirmDialog title={mode === 'suspend' ? `Suspend ${tenant.name}` : `Reactivate ${tenant.name}`} destructive={mode === 'suspend'} reasonOptional={mode === 'reactivate'} confirmLabel={mode === 'suspend' ? 'Suspend tenant' : 'Reactivate'} onClose={onClose}
      description={mode === 'suspend' ? `Suspends this tenant for ${tenant.user_count} members. Nothing is deleted, and you can reactivate it at any time. A suspended tenant cannot get new moderators.` : 'The tenant goes back to normal.'}
      onConfirm={async (v) => {
        try { await api('PATCH', `/tenants/${tenant.id}`, { action: mode, reason: v.reason || undefined }, { ifMatch: String(tenant.version) }) }
        catch (e) { if (e instanceof ApiError && e.status === 409) await onConflict(); throw e }
        await onDone(mode === 'suspend' ? `Suspended ${tenant.name}.` : `${tenant.name} is active again.`)
      }} />
  )
}
