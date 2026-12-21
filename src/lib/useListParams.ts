import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

export const PAGE_SIZE = 25

/** Paging, search, sort and filters live in the URL, so a refresh or shared link keeps the view. */
/** Pass { searchInUrl: false } where the search text could be personal data (names, phones, emails). */
export function useListParams(defaultSort: string, filterKeys: string[] = [], opts: { searchInUrl?: boolean } = {}) {
  const [sp, setSp] = useSearchParams()
  const page = Math.max(1, Number(sp.get('page')) || 1)
  const sort = sp.get('sort') || defaultSort
  const q = opts.searchInUrl === false ? '' : sp.get('q') || ''
  const filters = Object.fromEntries(filterKeys.map((k) => [k, sp.get(k) || ''])) as Record<string, string>

  function update(patch: Record<string, string | number>) {
    setSp((prev) => {
      const n = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(patch)) { if (v === '' || v === undefined) n.delete(k); else n.set(k, String(v)) }
      if (!('page' in patch)) n.delete('page') // any filter change goes back to page 1
      return n
    }, { replace: true })
  }
  return { page, sort, q, filters, update, setPage: (p: number) => update({ page: p }), setSort: (s: string) => update({ sort: s }) }
}

export function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
