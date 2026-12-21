import { useEffect, useRef, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { formatDateTimeIST } from '@/lib/format'
import { useDebounced, useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls, secondaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { useAuth } from '@/features/auth/AuthProvider'
import { ROLE_LABEL } from '@/lib/permissions'

interface AuditRow { id: string; at: string; actor: string; action: string; target: string; reason: string; ip: string }
const ACTIONS = ['auth.login', 'staff.invite', 'staff.accept_invite', 'staff.change_role', 'staff.disable', 'staff.enable', 'staff.reset_2fa', 'verification.approve', 'verification.reject', 'verification.request_reupload', 'report.assign', 'report.dismiss', 'report.warn', 'report.suspend', 'report.escalate', 'tenant.create', 'tenant.edit', 'tenant.suspend', 'tenant.reactivate', 'tenant.assign_moderator', 'account.change_password', 'account.recovery_codes', 'account.replace_authenticator', 'account.revoke_session', 'settings.update', 'masterdata.add', 'masterdata.edit', 'masterdata.disable', 'masterdata.enable', 'masterdata.merge', 'masterdata.delete', 'announcement.create', 'announcement.edit', 'announcement.schedule', 'announcement.cancel', 'guardian.approve', 'guardian.reject', 'guardian.revoke', 'payment.refund', 'payment.reconcile', 'export.payments', 'plan.create', 'plan.edit', 'plan.retire', 'plan.reactivate', 'plan.grant', 'privacy.verify_identity', 'privacy.fulfil', 'privacy.reject', 'grievance.acknowledge', 'grievance.assign', 'grievance.record_order', 'grievance.resolve', 'sanction.lift', 'sanction.extend', 'appeal.uphold', 'appeal.overturn', 'user.verify', 'user.warn', 'user.suspend', 'user.ban', 'user.recommend_ban', 'user.force_logout', 'user.delete', 'user.reveal', 'moderation.approve', 'moderation.reject', 'export.audit_logs', 'export.users']

export function AuditPage() {
  const { can, profile } = useAuth()
  const qc = useQueryClient()
  const lp = useListParams('-at', ['action', 'from', 'to'])
  const [search, setSearch] = useState(lp.q)
  const debounced = useDebounced(search)
  const prev = useRef(debounced)
  useEffect(() => { if (prev.current === debounced) return; prev.current = debounced; lp.update({ q: debounced }) }, [debounced]) // eslint-disable-line react-hooks/exhaustive-deps -- keep the search in the URL, back to page 1
  const [exporting, setExporting] = useState(false)
  const [link, setLink] = useState<{ url: string; rows: number; expires: string } | null>(null)

  const query = useQuery({
    queryKey: ['audit', lp.page, lp.sort, lp.q, lp.filters],
    queryFn: () => api<Page<AuditRow>>('GET', `/audit-logs${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, q: lp.q, action: lp.filters.action, from: lp.filters.from, to: lp.filters.to })}`),
  })

  const columns: ColumnDef<AuditRow, unknown>[] = [
    { id: 'at', header: 'Time', cell: ({ row: { original: r } }) => <span className="whitespace-nowrap">{formatDateTimeIST(r.at)}</span> },
    { id: 'actor', header: 'Actor', cell: ({ row: { original: r } }) => r.actor },
    { id: 'action', header: 'Action', cell: ({ row: { original: r } }) => <code>{r.action}</code> },
    { id: 'target', header: 'Target', cell: ({ row: { original: r } }) => r.target },
    { id: 'reason', header: 'Reason', cell: ({ row: { original: r } }) => r.reason || <span className="text-muted">None</span> },
    { id: 'ip', header: 'IP', cell: ({ row: { original: r } }) => r.ip },
  ]
  const scope = profile?.role === 'superadmin' ? 'All staff activity.' : profile?.role === 'moderator' ? 'Showing your own actions only.' : `Showing activity in ${profile?.tenant?.name ?? 'your tenant'} only.`

  return (
    <section>
      <PageHeader title="Audit logs" description={`Read-only record of who did what, to what, and why. ${scope}`}
        actions={can('audit.export') && <button onClick={() => setExporting(true)} className={`${secondaryBtn} inline-flex items-center gap-2`}><Download size={16} aria-hidden /> Export CSV</button>} />
      {profile && <p className="mb-3 text-[12px] text-muted">Signed in as {ROLE_LABEL[profile.role]}. Times are shown in IST.</p>}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-64"><Field id="audit-q" label="Search"><input id="audit-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Actor, action, target or reason" className={inputCls} /></Field></div>
        <div className="w-52"><Field id="audit-action" label="Action"><select id="audit-action" value={lp.filters.action} onChange={(e) => lp.update({ action: e.target.value })} className={inputCls}><option value="">All actions</option>{ACTIONS.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field></div>
        <div className="w-40"><Field id="audit-from" label="From"><input id="audit-from" type="date" value={lp.filters.from} onChange={(e) => lp.update({ from: e.target.value })} className={inputCls} /></Field></div>
        <div className="w-40"><Field id="audit-to" label="To"><input id="audit-to" type="date" value={lp.filters.to} onChange={(e) => lp.update({ to: e.target.value })} className={inputCls} /></Field></div>
      </div>

      {link && (
        <p role="status" className="mb-4 rounded-control border border-border bg-card p-3">
          Export ready ({link.rows} rows). <a href={link.url} download="audit-logs.csv" className="text-primary underline">Download CSV</a>, link expires {formatDateTimeIST(link.expires)}.
        </p>
      )}

      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['at', 'actor', 'action', 'target']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No audit entries match these filters." />

      {exporting && (
        <ConfirmDialog title="Export audit logs" description="Exports the entries that match the current filters. The download link expires soon and this export is itself logged." confirmLabel="Create export" requireTotp onClose={() => setExporting(false)}
          onConfirm={async (v) => {
            const r = await api<{ download_url: string; expires_at: string; rows: number }>('POST', '/exports', { kind: 'audit-logs', filters: { q: lp.q, action: lp.filters.action, from: lp.filters.from, to: lp.filters.to }, ...v })
            setLink({ url: r.download_url, rows: r.rows, expires: r.expires_at }); setExporting(false)
            await qc.invalidateQueries({ queryKey: ['audit'] })
          }} />
      )}
    </section>
  )
}
