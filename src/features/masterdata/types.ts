export type ListKey = 'religion' | 'caste' | 'location' | 'education' | 'occupation'
export interface MasterItem {
  id: string; type: ListKey; name: string; parent: { id: string; name: string } | null
  status: 'active' | 'disabled'; in_use: number; version: number; updated_at: string; has_children: boolean
}
export const LISTS: { key: ListKey; label: string; one: string; parent?: 'religion' | 'state' }[] = [
  { key: 'religion', label: 'Religion', one: 'religion' },
  { key: 'caste', label: 'Caste', one: 'caste', parent: 'religion' },
  { key: 'location', label: 'Location', one: 'state or city', parent: 'state' },
  { key: 'education', label: 'Education', one: 'education' },
  { key: 'occupation', label: 'Occupation', one: 'occupation' },
]
export type Summary = Record<ListKey, { values: number; active: number }>
