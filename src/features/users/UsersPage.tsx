import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { formatDateIST, formatDateTimeIST } from '@/lib/format'
import { useDebounced, useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls, secondaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { useAuth } from '@/features/auth/AuthProvider'
import { PlanBadge, UserStatusBadge, VerificationBadge, type UserStatus, type Verification } from './badges'

export interface UserRow {
  id: string; name: string; status: UserStatus; plan: 'free' | 'premium'; verification: Verification; completion: number
  last_active: string; joined: string; phone_masked: string; email_masked: string; tenant: { id: string; name: string } | null
}

export function UsersPage() {
  const { can } = useAuth()
  const qc = useQueryClient()
  // Search text can be a name, so it stays out of the URL. Paging, sort and filters stay in it.
  const lp = useListParams('-joined', ['status', 'plan', 'verification'], { searchInUrl: false })
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const prev = useRef(q)
  useEffect(() => { if (prev.current === q) return; prev.current = q; lp.update({}) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps -- back to page 1 when the search changes

  const [exporting, setExporting] = useState(false)
  const [link, setLink] = useState<{ url: string; rows: number; expires: string } | null>(null)

  const query = useQuery({
    queryKey: ['users', lp.page, lp.sort, q, lp.filters],
    queryFn: () => api<Page<UserRow>>('GET', `/users${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, q, status: lp.filters.status, plan: lp.filters.plan, verification: lp.filters.verification })}`),
  })

  const columns: ColumnDef<UserRow, unknown>[] = [
    { id: 'name', header: 'Name', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/users/${r.id}`} className="font-medium text-primary underline">{r.name}</Link><p className="text-[12px] text-muted">{r.email_masked}</p></div> },
    { id: 'id', header: 'ID', cell: ({ row: { original: r } }) => r.id },
    { id: 'phone', header: 'Phone', cell: ({ row: { original: r } }) => r.phone_masked },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => <UserStatusBadge status={r.status} /> },
    { id: 'plan', header: 'Plan', cell: ({ row: { original: r } }) => <PlanBadge plan={r.plan} /> },
    { id: 'verification', header: 'Verification', cell: ({ row: { original: r } }) => <VerificationBadge value={r.verification} /> },
    { id: 'completion', header: 'Profile', cell: ({ row: { original: r } }) => `${r.completion}%` },
    { id: 'last_active', header: 'Last active', cell: ({ row: { original: r } }) => <span className="whitespace-nowrap">{formatDateTimeIST(r.last_active)}</span> },
    { id: 'joined', header: 'Joined', cell: ({ row: { original: r } }) => <span className="whitespace-nowrap">{formatDateIST(r.joined)}</span> },
  ]
  const sel = (id: string, label: string, key: string, options: [string, string][]) => (
    <div className="w-44"><Field id={id} label={label}><select id={id} value={lp.filters[key]} onChange={(e) => lp.update({ [key]: e.target.value })} className={inputCls}><option value="">All</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field></div>
  )

  return (
    <section>
      <PageHeader title="Users" description="Phone numbers and emails are masked. Open a user to see their full profile."
        actions={can('users.edit') && <button onClick={() => setExporting(true)} className={`${secondaryBtn} inline-flex items-center gap-2`}><Download size={16} aria-hidden /> Export CSV</button>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-64"><Field id="users-q" label="Search"><input id="users-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or user ID" className={inputCls} /></Field></div>
        {sel('users-status', 'Status', 'status', [['active', 'Active'], ['suspended', 'Suspended'], ['banned', 'Banned']])}
        {sel('users-plan', 'Plan', 'plan', [['free', 'Free'], ['premium', 'Premium']])}
        {sel('users-verif', 'Verification', 'verification', [['verified', 'Verified'], ['pending', 'In review'], ['rejected', 'Rejected'], ['unverified', 'Not submitted']])}
      </div>
      {link && <p role="status" className="mb-4 rounded-control border border-border bg-card p-3">Export ready ({link.rows} rows, no contact details). <a href={link.url} download="users.csv" className="text-primary underline">Download CSV</a>, link expires {formatDateTimeIST(link.expires)}.</p>}
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['name', 'id', 'status', 'plan', 'verification', 'completion', 'last_active', 'joined']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No users match these filters." />
      {exporting && (
        <ConfirmDialog title="Export users" description="Exports the users that match the current filters, without contact details. The download link expires soon and this export is logged." confirmLabel="Create export" requireTotp onClose={() => setExporting(false)}
          onConfirm={async (v) => {
            const r = await api<{ download_url: string; expires_at: string; rows: number }>('POST', '/exports', { kind: 'users', filters: { status: lp.filters.status, plan: lp.filters.plan, verification: lp.filters.verification }, ...v })
            setLink({ url: r.download_url, rows: r.rows, expires: r.expires_at }); setExporting(false)
            await qc.invalidateQueries({ queryKey: ['audit'] })
          }} />
      )}
    </section>
  )
}
