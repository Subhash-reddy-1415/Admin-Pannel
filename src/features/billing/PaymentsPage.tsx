import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Download, RefreshCw } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { formatDateTimeIST, formatINR } from '@/lib/format'
import { useDebounced, useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls, secondaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { PaymentStatusBadge } from './badges'
import { PaymentDialog, RefundDialog } from './PaymentDialogs'
import type { PaymentRow, PlanRow } from './types'

type Summary = { collected_inr: number; refunded_inr: number; waiting: number }
type Dialog = { kind: 'details' | 'refund'; pay: PaymentRow } | { kind: 'reconcile' } | { kind: 'export' }

/** Newest first. Status comes from verified Razorpay webhooks, never from a button. Refreshes every 30 seconds. */
export function PaymentsPage() {
  const qc = useQueryClient()
  const lp = useListParams('-created_at', ['view', 'status', 'plan', 'from', 'to'], { searchInUrl: false })
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const prev = useRef(q)
  useEffect(() => { if (prev.current === q) return; prev.current = q; lp.update({}) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps -- back to page 1 when the search changes
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [link, setLink] = useState<{ url: string; rows: number; expires: string } | null>(null)

  const query = useQuery({
    queryKey: ['payments', lp.page, lp.sort, q, lp.filters],
    queryFn: () => api<Page<PaymentRow> & { summary: Summary }>('GET', `/payments${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, q, ...lp.filters })}`),
    refetchInterval: 30_000,
  })
  const plans = useQuery({ queryKey: ['plans', 'all'], queryFn: () => api<Page<PlanRow>>('GET', '/plans?page_size=100&sort=name') })
  const refresh = async () => { await Promise.all(['payments', 'payment', 'audit', 'subscriptions', 'plans', 'user', 'users'].map((k) => qc.invalidateQueries({ queryKey: [k] }))) }
  const done = async (msg: string) => { setDialog(null); setNotice(msg); await refresh() }
  const s = query.data?.summary
  const small = 'inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px] hover:bg-background'

  const columns: ColumnDef<PaymentRow, unknown>[] = [
    { id: 'id', header: 'Razorpay payment', cell: ({ row: { original: r } }) => <div className="leading-tight"><p className="break-all font-medium">{r.id}</p><p className="break-all text-[12px] text-muted">{r.order_id}</p></div> },
    { id: 'member', header: 'Member', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/users/${r.user.id}`} className="text-primary underline">{r.user.name}</Link><p className="text-[12px] text-muted">{r.user.id}</p></div> },
    { id: 'plan', header: 'Plan', cell: ({ row: { original: r } }) => <div className="leading-tight"><p>{r.plan.name}</p><p className="text-[12px] text-muted">{r.method}</p></div> },
    { id: 'amount_inr', header: 'Amount', cell: ({ row: { original: r } }) => <div className="leading-tight"><p className="font-medium">{formatINR(r.amount_inr)}</p>{r.refunded_inr > 0 && <p className="text-[12px] text-muted">{formatINR(r.refunded_inr)} refunded</p>}</div> },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => <div className="flex flex-col gap-1"><PaymentStatusBadge status={r.status} />{r.refund_pending && <StatusBadge tone="warning">Refund pending</StatusBadge>}{r.waiting_too_long && <span className="text-[12px] text-warning">No confirmation for over an hour</span>}</div> },
    { id: 'created_at', header: 'Date', cell: ({ row: { original: r } }) => <span className="whitespace-nowrap">{formatDateTimeIST(r.created_at)}</span> },
    { id: 'invoice', header: 'Invoice', cell: ({ row: { original: r } }) => r.invoice_no ?? <span className="text-muted">None</span> },
    { id: 'actions', header: 'Actions', cell: ({ row: { original: r } }) => <div className="flex flex-wrap gap-1"><button className={small} onClick={() => setDialog({ kind: 'details', pay: r })}>Details</button>{(r.status === 'paid' || r.status === 'partially_refunded') && r.amount_inr > r.refunded_inr && <button className={`${small} text-destructive`} onClick={() => setDialog({ kind: 'refund', pay: r })}>Refund</button>}</div> },
  ]
  const sel = (id: string, label: string, key: string, options: [string, string][], all: string) => (
    <div className="w-44"><Field id={id} label={label}><select id={id} value={lp.filters[key]} onChange={(e) => lp.update({ [key]: e.target.value })} className={inputCls}><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field></div>
  )

  return (
    <section>
      <PageHeader title="Payments and refunds" description="Payments from Razorpay. A payment's status only changes when Razorpay confirms it, so nothing here can be marked paid by hand. Refunds need a reason and a fresh authenticator code."
        actions={<div className="flex flex-wrap gap-2"><button onClick={() => setDialog({ kind: 'reconcile' })} className={`${secondaryBtn} inline-flex items-center gap-2`}><RefreshCw size={16} aria-hidden /> Reconcile with Razorpay</button><button onClick={() => setDialog({ kind: 'export' })} className={`${secondaryBtn} inline-flex items-center gap-2`}><Download size={16} aria-hidden /> Export CSV</button></div>} />
      {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}
      {link && <p role="status" className="mb-4 rounded-control border border-border bg-card p-3">Export ready ({link.rows} rows, no contact details). <a href={link.url} download="payments.csv" className="text-primary underline">Download CSV</a>, link expires {formatDateTimeIST(link.expires)}.</p>}
      {s && (
        <dl className="mb-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-card border border-border bg-card p-4"><dt className="text-muted">Collected (current filters)</dt><dd className="text-[24px] font-semibold">{formatINR(s.collected_inr)}</dd></div>
          <div className="rounded-card border border-border bg-card p-4"><dt className="text-muted">Refunded</dt><dd className="text-[24px] font-semibold">{formatINR(s.refunded_inr)}</dd></div>
          <div className="rounded-card border border-border bg-card p-4"><dt className="text-muted">Waiting over an hour</dt><dd className={`text-[24px] font-semibold ${s.waiting ? 'text-warning' : ''}`}>{s.waiting}</dd></div>
        </dl>
      )}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-60"><Field id="pm-q" label="Search"><input id="pm-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Payment ID, order or member" className={inputCls} /></Field></div>
        {sel('pm-status', 'Status', 'status', [['paid', 'Paid'], ['pending', 'Waiting for confirmation'], ['failed', 'Failed'], ['refunded', 'Refunded']], 'All')}
        {sel('pm-view', 'Attention', 'view', [['waiting', 'No confirmation for over an hour']], 'Everything')}
        {sel('pm-plan', 'Plan', 'plan', (plans.data?.items ?? []).map((p) => [p.id, p.name]), 'All plans')}
        <div className="w-40"><Field id="pm-from" label="From"><input id="pm-from" type="date" value={lp.filters.from} onChange={(e) => lp.update({ from: e.target.value })} className={inputCls} /></Field></div>
        <div className="w-40"><Field id="pm-to" label="To"><input id="pm-to" type="date" value={lp.filters.to} onChange={(e) => lp.update({ to: e.target.value })} className={inputCls} /></Field></div>
      </div>
      <DataTable columns={columns} data={query.data?.items} total={query.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['created_at', 'amount_inr', 'status']}
        onSort={lp.setSort} onPage={lp.setPage} loading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} emptyText="No payments match these filters." />

      {dialog?.kind === 'details' && <PaymentDialog pay={dialog.pay} onClose={() => setDialog(null)} onRefund={() => setDialog({ kind: 'refund', pay: dialog.pay })} />}
      {dialog?.kind === 'refund' && <RefundDialog pay={dialog.pay} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'reconcile' && (
        <ConfirmDialog title="Reconcile with Razorpay" description="Asks Razorpay about every payment still waiting for confirmation and fixes the ones whose confirmation never arrived. It changes nothing else." confirmLabel="Reconcile" reasonOptional onClose={() => setDialog(null)}
          onConfirm={async (v) => {
            const r = await api<{ checked: number; matched: number; fixed: { id: string; to: string }[] }>('POST', '/payments/reconcile', { reason: v.reason || undefined })
            await done(r.fixed.length ? `Checked ${r.checked} payments and fixed ${r.fixed.length}: ${r.fixed.map((f) => `${f.id.slice(0, 12)}… is now ${f.to}`).join(', ')}.` : `Checked ${r.checked} payments. Everything already matches Razorpay.`)
          }} />
      )}
      {dialog?.kind === 'export' && (
        <ConfirmDialog title="Export payments" description="Exports the payments that match the current filters, without contact details. The link expires soon and this export is logged." confirmLabel="Create export" requireTotp onClose={() => setDialog(null)}
          onConfirm={async (v) => {
            const r = await api<{ download_url: string; expires_at: string; rows: number }>('POST', '/exports', { kind: 'payments', filters: { ...lp.filters, q }, ...v })
            setLink({ url: r.download_url, rows: r.rows, expires: r.expires_at }); setDialog(null); await qc.invalidateQueries({ queryKey: ['audit'] })
          }} />
      )}
    </section>
  )
}
