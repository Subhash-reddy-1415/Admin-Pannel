import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, ApiError, newIdempotencyKey, qs, type Page } from '@/lib/api-client'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls } from '@/components/Field'
import { LISTS, type ListKey, type MasterItem } from './types'

const invalid = (details: Record<string, string>) => new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', details) // shown next to the field by the dialog
const members = (n: number) => `${n} ${n === 1 ? 'member' : 'members'}`

/** Parents a new value can sit under: religions for castes, states for cities. */
function useParents(type: ListKey) {
  const kind = LISTS.find((l) => l.key === type)?.parent
  return useQuery({
    queryKey: ['master-parents', type], enabled: !!kind,
    queryFn: () => api<Page<MasterItem>>('GET', `/master-data${qs(kind === 'religion' ? { type: 'religion', status: 'active', page_size: 100 } : { type: 'location', parent: 'none', status: 'active', page_size: 100 })}`),
  })
}

export function AddDialog({ type, onClose, onDone }: { type: ListKey; onClose: () => void; onDone: (msg: string) => Promise<void> }) {
  const meta = LISTS.find((l) => l.key === type)!
  const [name, setName] = useState('')
  const [parent, setParent] = useState('')
  const parents = useParents(type)
  const idem = useRef(newIdempotencyKey())
  return (
    <ConfirmDialog title={`Add ${meta.one}`} confirmLabel="Add" reasonOptional reasonLabel="Note" onClose={onClose}
      onConfirm={async () => {
        if (type === 'caste' && !parent) throw invalid({ parent_id: 'Choose the religion this belongs to' })
        const r = await api<MasterItem>('POST', '/master-data', { type, name, parent_id: parent || undefined }, { idempotencyKey: idem.current })
        await onDone(`Added ${r.name}.`)
      }}>
      {(e) => (
        <>
          {meta.parent && (
            <Field id="md-parent" label={meta.parent === 'religion' ? 'Religion' : 'State'} error={e.parent_id} hint={meta.parent === 'state' ? 'Leave empty to add a state itself.' : undefined}>
              <select id="md-parent" value={parent} onChange={(ev) => setParent(ev.target.value)} className={inputCls}><option value="">{meta.parent === 'state' ? 'None (this is a state)' : 'Choose a religion'}</option>{parents.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </Field>
          )}
          <Field id="md-name" label="Name" error={e.name}><input id="md-name" value={name} onChange={(ev) => setName(ev.target.value)} className={inputCls} /></Field>
        </>
      )}
    </ConfirmDialog>
  )
}

export function EditDialog({ item, onClose, onDone, onConflict }: { item: MasterItem; onClose: () => void; onDone: (msg: string) => Promise<void>; onConflict: () => Promise<void> }) {
  const [name, setName] = useState(item.name)
  return (
    <ConfirmDialog title={`Rename ${item.name}`} confirmLabel="Save" reasonOptional reasonLabel="Note" onClose={onClose}
      description={item.in_use > 0 ? `${members(item.in_use)} use this value. They will see the new name.` : undefined}
      onConfirm={async () => {
        try { await api('PATCH', `/master-data/${item.id}`, { action: 'edit', name }, { ifMatch: String(item.version) }) }
        catch (e) { if (e instanceof ApiError && e.status === 409) await onConflict(); throw e }
        await onDone(`Renamed to ${name.trim()}.`)
      }}>
      {(e) => <Field id="md-rename" label="Name" error={e.name}><input id="md-rename" value={name} onChange={(ev) => setName(ev.target.value)} className={inputCls} /></Field>}
    </ConfirmDialog>
  )
}

/** Merge a duplicate into the value to keep. Everyone using the old one switches over. */
export function MergeDialog({ item, onClose, onDone, onConflict }: { item: MasterItem; onClose: () => void; onDone: (msg: string) => Promise<void>; onConflict: () => Promise<void> }) {
  const [into, setInto] = useState('')
  const options = useQuery({ queryKey: ['master-merge', item.id], queryFn: () => api<Page<MasterItem>>('GET', `/master-data${qs({ type: item.type, status: 'active', parent: item.parent?.id ?? 'none', page_size: 100 })}`) })
  const choices = (options.data?.items ?? []).filter((o) => o.id !== item.id)
  const target = choices.find((o) => o.id === into)
  return (
    <ConfirmDialog title={`Merge ${item.name}`} destructive confirmLabel="Merge" reasonLabel="Reason" onClose={onClose}
      description={`Use this for duplicates and spelling mistakes. ${members(item.in_use)} using ${item.name} will switch to the value you choose, and ${item.name} is removed. This cannot be undone.`}
      onConfirm={async (v) => {
        if (!into) throw invalid({ into_id: 'Choose the value to keep' })
        try { await api('POST', `/master-data/${item.id}/merge`, { into_id: into, reason: v.reason }, { ifMatch: String(item.version) }) }
        catch (e) { if (e instanceof ApiError && e.status === 409) await onConflict(); throw e }
        await onDone(`Merged ${item.name} into ${target?.name ?? 'the other value'}.`)
      }}>
      {(e) => <Field id="md-into" label="Keep this value" error={e.into_id}><select id="md-into" value={into} onChange={(ev) => setInto(ev.target.value)} className={inputCls}><option value="">Choose</option>{choices.map((o) => <option key={o.id} value={o.id}>{o.name} ({members(o.in_use)})</option>)}</select></Field>}
    </ConfirmDialog>
  )
}

export function StatusDialog({ item, mode, onClose, onDone, onConflict }: { item: MasterItem; mode: 'disable' | 'enable' | 'delete'; onClose: () => void; onDone: (msg: string) => Promise<void>; onConflict: () => Promise<void> }) {
  const text = {
    disable: { title: `Disable ${item.name}`, label: 'Disable', msg: `${item.name} is disabled.`, d: `It can no longer be chosen. ${members(item.in_use)} who already use it keep it.` },
    enable: { title: `Enable ${item.name}`, label: 'Enable', msg: `${item.name} is enabled.`, d: 'It can be chosen again.' },
    delete: { title: `Delete ${item.name}`, label: 'Delete', msg: `Deleted ${item.name}.`, d: 'Removes this value for good. Only possible when no member uses it.' },
  }[mode]
  return (
    <ConfirmDialog title={text.title} description={text.d} confirmLabel={text.label} destructive={mode !== 'enable'} reasonOptional={mode === 'enable'} onClose={onClose}
      onConfirm={async (v) => {
        try {
          if (mode === 'delete') await api('DELETE', `/master-data/${item.id}`, { reason: v.reason }, { ifMatch: String(item.version) })
          else await api('PATCH', `/master-data/${item.id}`, { action: mode, reason: v.reason || undefined }, { ifMatch: String(item.version) })
        } catch (e) { if (e instanceof ApiError && e.status === 409) await onConflict(); throw e }
        await onDone(text.msg)
      }} />
  )
}
