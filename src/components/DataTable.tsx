import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { ApiError } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'

/** Server-side paging and sorting: the table only displays what the API returned. Column id = sort key. */
export function DataTable<T>({ columns, data, total, page, pageSize, sort, sortable = [], onSort, onPage, loading, error, onRetry, emptyText }: {
  columns: ColumnDef<T, unknown>[]
  data: T[] | undefined
  total: number
  page: number
  pageSize: number
  sort: string
  sortable?: string[]
  onSort: (next: string) => void
  onPage: (page: number) => void
  loading: boolean
  error: unknown
  onRetry: () => void
  emptyText: string
}) {
  const table = useReactTable({
    data: data ?? [], columns, getCoreRowModel: getCoreRowModel(),
    manualPagination: true, manualSorting: true, pageCount: Math.max(1, Math.ceil(total / pageSize)),
  })
  const sortKey = sort.replace(/^-/, '')
  const desc = sort.startsWith('-')
  const cols = columns.length
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)

  return (
    <div className="rounded-card border border-border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-border text-[12px] text-muted">
                {hg.headers.map((h) => {
                  const canSort = sortable.includes(h.column.id)
                  const active = sortKey === h.column.id
                  const Icon = !active ? ArrowUpDown : desc ? ArrowDown : ArrowUp
                  return (
                    <th key={h.id} scope="col" aria-sort={active ? (desc ? 'descending' : 'ascending') : undefined} className="h-10 px-4 font-medium">
                      {canSort ? (
                        <button onClick={() => onSort(active && !desc ? `-${h.column.id}` : h.column.id)} className="inline-flex items-center gap-1 hover:text-foreground">
                          {flexRender(h.column.columnDef.header, h.getContext())}<Icon size={12} aria-hidden />
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {loading && <tr><td colSpan={cols} className="h-24 px-4 text-center text-muted" role="status">Loading…</td></tr>}
            {!loading && !!error && (
              <tr><td colSpan={cols} className="h-24 px-4 text-center">
                <p role="alert" className="text-destructive">{errorMessage(error)}</p>
                {error instanceof ApiError && error.requestId && <p className="text-[12px] text-muted">Request ID {error.requestId}</p>}
                <button onClick={onRetry} className="mt-2 h-9 rounded-control border border-border px-3">Try again</button>
              </td></tr>
            )}
            {!loading && !error && data?.length === 0 && <tr><td colSpan={cols} className="h-24 px-4 text-center text-muted">{emptyText}</td></tr>}
            {!loading && !error && table.getRowModel().rows.map((r) => (
              <tr key={r.id} className="h-11 border-b border-border last:border-0">
                {r.getVisibleCells().map((c) => <td key={c.id} className="px-4">{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[12px] text-muted">
        <span>{total === 0 ? 'No results' : `Showing ${from}–${to} of ${total}`}</span>
        <div className="flex gap-2">
          <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="h-8 rounded-control border border-border px-3 text-foreground disabled:opacity-50">Previous</button>
          <button disabled={to >= total} onClick={() => onPage(page + 1)} className="h-8 rounded-control border border-border px-3 text-foreground disabled:opacity-50">Next</button>
        </div>
      </div>
    </div>
  )
}
