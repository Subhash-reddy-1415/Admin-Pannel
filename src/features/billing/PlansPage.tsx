import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Gift, Pencil, Plus, Power, Undo2 } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { formatDateIST, formatDuration, formatINR } from '@/lib/format'
import { useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls, primaryBtn, secondaryBtn } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { GrantDialog, PlanFormDialog } from './PlanDialogs'
import { months, type PlanRow, type SubRow } from './types'

type Dialog = { kind: 'new' } | { kind: 'grant' } | { kind: 'edit' | 'retire' | 'reactivate'; plan: PlanRow }

export function PlansPage() {
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'subscribers' ? 'subscribers' : 'plans'
  const lp = useListParams('price_inr', ['status', 'plan', 'source'], { searchInUrl: false })
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const plans = useQuery({
    queryKey: ['plans', lp.page, lp.sort, lp.filters.status],
    queryFn: () => api<Page<PlanRow>>('GET', `/plans${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, status: lp.filters.status })}`),
  })
  const allPlans = useQuery({ queryKey: ['plans', 'all'], queryFn: () => api<Page<PlanRow>>('GET', '/plans?page_size=100&sort=name') })
  const subs = useQuery({
    queryKey: ['subscriptions', lp.page, lp.sort, lp.filters],
    queryFn: () => api<Page<SubRow>>('GET', `/subscriptions${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort === 'price_inr' ? 'ends_at' : lp.sort, status: lp.filters.status || 'active', plan: lp.filters.plan, source: lp.filters.source })}`),
    enabled: tab === 'subscribers',
  })

  const refresh = async () => { await Promise.all(['plans', 'subscriptions', 'audit', 'users', 'user'].map((k) => qc.invalidateQueries({ queryKey: [k] }))) }
  const saved = async (msg: string) => { setDialog(null); setNotice(msg); await refresh() }
  const switchTab = (t: 'plans' | 'subscribers') => { setParams(t === 'subscribers' ? { tab: 'subscribers' } : {}, { replace: true }); setNotice(null) }
  const small = 'inline-flex h-8 items-center gap-1 rounded-control border border-border px-2 text-[12px] hover:bg-background'
  const activePlans = (allPlans.data?.items ?? []).filter((p) => p.status === 'active')

  const planColumns: ColumnDef<PlanRow, unknown>[] = [
    { id: 'name', header: 'Plan', cell: ({ row: { original: r } }) => <div className="leading-tight"><p className="font-medium">{r.name}</p><p className="max-w-xs text-[12px] text-muted">{r.description}</p></div> },
    { id: 'price_inr', header: 'Price', cell: ({ row: { original: r } }) => <div className="leading-tight"><p className="font-medium">{formatINR(r.price_inr)}</p><p className="text-[12px] text-muted">for {months(r.duration_months)}</p></div> },
    { id: 'limits', header: 'Limits', cell: ({ row: { original: r } }) => <ul className="text-[12px] leading-tight"><li>{r.limits.interests_per_day} interests a day</li><li>{r.limits.contact_views_per_month} contact views a month</li><li>{r.limits.boosts_per_month} boosts a month</li></ul> },
    { id: 'active_subscribers', header: 'Active members', cell: ({ row: { original: r } }) => r.active_subscribers },
    { id: 'status', header: 'Status', cell: ({ row: { original: r } }) => r.status === 'active' ? <StatusBadge tone="success">On sale</StatusBadge> : <StatusBadge tone="neutral">Retired</StatusBadge> },
    { id: 'actions', header: 'Actions', cell: ({ row: { original: r } }) => (
      <div className="flex flex-wrap gap-1">
        {r.status === 'active'
          ? <><button className={small} onClick={() => setDialog({ kind: 'edit', plan: r })}><Pencil size={14} aria-hidden /> Edit</button><button className={`${small} text-destructive`} onClick={() => setDialog({ kind: 'retire', plan: r })}><Power size={14} aria-hidden /> Retire</button></>
          : <button className={small} onClick={() => setDialog({ kind: 'reactivate', plan: r })}><Undo2 size={14} aria-hidden /> Put back on sale</button>}
      </div>
    ) },
  ]
  const subColumns: ColumnDef<SubRow, unknown>[] = [
    { id: 'member', header: 'Member', cell: ({ row: { original: r } }) => <div className="leading-tight"><Link to={`/users/${r.user.id}`} className="font-medium text-primary underline">{r.user.name}</Link><p className="text-[12px] text-muted">{r.user.id}</p></div> },
    { id: 'plan', header: 'Plan', cell: ({ row: { original: r } }) => r.plan.name },
    { id: 'source', header: 'How', cell: ({ row: { original: r } }) => r.source === 'grant' ? <span className="inline-flex items-center gap-1"><Gift size={14} aria-hidden /> Granted by {r.granted_by}</span> : 'Bought' },
    { id: 'price_paid_inr', header: 'Paid', cell: ({ row: { original: r } }) => r.price_paid_inr ? formatINR(r.price_paid_inr) : <span className="text-muted">Free</span> },
    { id: 'started_at', header: 'Started', cell: ({ row: { original: r } }) => formatDateIST(r.started_at) },
    { id: 'ends_at', header: 'Ends', cell: ({ row: { original: r } }) => { const left = new Date(r.ends_at).getTime() - Date.now(); return <div className="leading-tight"><p>{formatDateIST(r.ends_at)}</p><p className="text-[12px] text-muted">{left > 0 ? `in ${formatDuration(left)}` : 'ended'}</p></div> } },
  ]

  const d = dialog
  return (
    <section>
      <PageHeader title="Plans and subscriptions" description="Premium plans and who has them. Changing a price never changes what current members pay. It applies to new purchases only."
        actions={<div className="flex flex-wrap gap-2"><button onClick={() => setDialog({ kind: 'grant' })} className={`${secondaryBtn} inline-flex items-center gap-2`}><Gift size={16} aria-hidden /> Grant plan</button><button onClick={() => setDialog({ kind: 'new' })} className={`${primaryBtn} inline-flex items-center gap-2`}><Plus size={16} aria-hidden /> New plan</button></div>} />
      <div role="tablist" aria-label="Sections" className="mb-4 flex gap-1 border-b border-border">
        <button role="tab" aria-selected={tab === 'plans'} onClick={() => switchTab('plans')} className={`h-10 px-4 ${tab === 'plans' ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted hover:text-foreground'}`}>Plans</button>
        <button role="tab" aria-selected={tab === 'subscribers'} onClick={() => switchTab('subscribers')} className={`h-10 px-4 ${tab === 'subscribers' ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted hover:text-foreground'}`}>Subscribers</button>
      </div>
      {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}

      {tab === 'plans' ? (
        <>
          <div className="mb-4 w-48"><Field id="pl-status" label="Show"><select id="pl-status" value={lp.filters.status} onChange={(e) => lp.update({ status: e.target.value })} className={inputCls}><option value="">All plans</option><option value="active">On sale</option><option value="retired">Retired</option></select></Field></div>
          <DataTable columns={planColumns} data={plans.data?.items} total={plans.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['name', 'price_inr', 'active_subscribers']}
            onSort={lp.setSort} onPage={lp.setPage} loading={plans.isLoading} error={plans.error} onRetry={() => void plans.refetch()} emptyText="No plans yet." />
        </>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div className="w-48"><Field id="sb-status" label="Show"><select id="sb-status" value={lp.filters.status} onChange={(e) => lp.update({ status: e.target.value })} className={inputCls}><option value="">Active now</option><option value="ended">Ended</option></select></Field></div>
            <div className="w-48"><Field id="sb-plan" label="Plan"><select id="sb-plan" value={lp.filters.plan} onChange={(e) => lp.update({ plan: e.target.value })} className={inputCls}><option value="">All plans</option>{allPlans.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field></div>
            <div className="w-48"><Field id="sb-source" label="How"><select id="sb-source" value={lp.filters.source} onChange={(e) => lp.update({ source: e.target.value })} className={inputCls}><option value="">Bought or granted</option><option value="purchase">Bought</option><option value="grant">Granted</option></select></Field></div>
          </div>
          <DataTable columns={subColumns} data={subs.data?.items} total={subs.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort === 'price_inr' ? 'ends_at' : lp.sort} sortable={['ends_at', 'started_at', 'price_paid_inr']}
            onSort={lp.setSort} onPage={lp.setPage} loading={subs.isLoading} error={subs.error} onRetry={() => void subs.refetch()} emptyText="No subscriptions match these filters." />
        </>
      )}

      {d?.kind === 'new' && <PlanFormDialog onClose={() => setDialog(null)} onSaved={saved} onConflict={refresh} />}
      {d?.kind === 'edit' && <PlanFormDialog plan={d.plan} onClose={() => setDialog(null)} onSaved={saved} onConflict={refresh} />}
      {d?.kind === 'grant' && <GrantDialog plans={activePlans} onClose={() => setDialog(null)} onSaved={saved} />}
      {d?.kind === 'retire' && (
        <ConfirmDialog title={`Retire ${d.plan.name}`} destructive confirmLabel="Retire plan" onClose={() => setDialog(null)}
          description={`The plan stops being sold. ${d.plan.active_subscribers} member${d.plan.active_subscribers === 1 ? '' : 's'} keep it until it ends.`}
          onConfirm={async (v) => { await api('PATCH', `/plans/${d.plan.id}`, { action: 'retire', reason: v.reason }, { ifMatch: String(d.plan.version) }); await saved(`Retired ${d.plan.name}.`) }} />
      )}
      {d?.kind === 'reactivate' && (
        <ConfirmDialog title={`Put ${d.plan.name} back on sale`} confirmLabel="Put on sale" reasonOptional onClose={() => setDialog(null)}
          onConfirm={async (v) => { await api('PATCH', `/plans/${d.plan.id}`, { action: 'reactivate', reason: v.reason || undefined }, { ifMatch: String(d.plan.version) }); await saved(`${d.plan.name} is on sale again.`) }} />
      )}
    </section>
  )
}
