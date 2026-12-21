import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { api, qs, type Page } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateTimeIST } from '@/lib/format'
import { useListParams, PAGE_SIZE } from '@/lib/useListParams'
import { DataTable } from '@/components/DataTable'
import { Field, inputCls } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { FlagsPanel, LimitsPanel, WeightsPanel } from './Panels'
import { SECTION_LABEL, type HistoryRow, type SettingsData } from './types'

const TABS = [['flags', 'Feature flags'], ['weights', 'Compatibility weights'], ['limits', 'Limits'], ['history', 'Change history']] as const
type Tab = (typeof TABS)[number][0]

export function SettingsPage() {
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'flags') as Tab
  const lp = useListParams('-at', ['section'])
  const [notice, setNotice] = useState<string | null>(null)
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<SettingsData>('GET', '/settings') })
  const history = useQuery({
    queryKey: ['settings-history', lp.page, lp.sort, lp.filters.section], enabled: tab === 'history',
    queryFn: () => api<Page<HistoryRow>>('GET', `/settings/history${qs({ page: lp.page, page_size: PAGE_SIZE, sort: lp.sort, section: lp.filters.section })}`),
  })
  const refresh = async () => { await Promise.all(['settings', 'settings-history', 'audit'].map((k) => qc.invalidateQueries({ queryKey: [k] }))) }
  const done = async (msg: string) => { setNotice(msg); await refresh() }
  const switchTab = (t: Tab) => { setParams(t === 'flags' ? {} : { tab: t }, { replace: true }); setNotice(null) }
  const s = settings.data

  const columns: ColumnDef<HistoryRow, unknown>[] = [
    { id: 'at', header: 'When', cell: ({ row: { original: r } }) => <span className="whitespace-nowrap">{formatDateTimeIST(r.at)}</span> },
    { id: 'actor', header: 'Who', cell: ({ row: { original: r } }) => r.actor },
    { id: 'section', header: 'Section', cell: ({ row: { original: r } }) => SECTION_LABEL[r.section] },
    { id: 'changes', header: 'What changed', cell: ({ row: { original: r } }) => <ul className="py-2 leading-tight">{r.changes.map((c) => <li key={c.key}>{c.label}: <span className="text-muted">{c.from}</span> to <strong>{c.to}</strong></li>)}</ul> },
    { id: 'reason', header: 'Why', cell: ({ row: { original: r } }) => r.reason },
  ]

  return (
    <section>
      <PageHeader title="Settings and feature flags" description="Switches, match weights and limits that change how the app behaves for every member. Every change needs a reason and is kept in the history." />
      <div role="tablist" aria-label="Sections" className="mb-4 flex flex-wrap gap-1 border-b border-border">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => switchTab(k)} className={`h-10 px-4 ${tab === k ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted hover:text-foreground'}`}>{l}</button>)}
      </div>
      {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-control border border-border bg-card p-3 text-success"><CheckCircle2 size={16} aria-hidden /> {notice}</p>}
      {tab !== 'history' && settings.isLoading && <p role="status" className="text-muted">Loading…</p>}
      {tab !== 'history' && !!settings.error && <div role="alert"><p className="mb-2 text-destructive">{errorMessage(settings.error)}</p><button onClick={() => void settings.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button></div>}
      {/* key = version, so the form resets to the saved values after every save or reload */}
      {s && tab === 'flags' && <FlagsPanel key={s.flags.version} data={s.flags} onDone={done} onConflict={refresh} />}
      {s && tab === 'weights' && <WeightsPanel key={s.weights.version} data={s.weights} onDone={done} onConflict={refresh} />}
      {s && tab === 'limits' && <LimitsPanel key={`${s.interest.version}-${s.uploads.version}`} data={s} onDone={done} onConflict={refresh} />}
      {tab === 'history' && (
        <>
          <div className="mb-4 w-56"><Field id="st-section" label="Section"><select id="st-section" value={lp.filters.section} onChange={(e) => lp.update({ section: e.target.value })} className={inputCls}><option value="">All sections</option>{Object.entries(SECTION_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
          <DataTable columns={columns} data={history.data?.items} total={history.data?.total ?? 0} page={lp.page} pageSize={PAGE_SIZE} sort={lp.sort} sortable={['at']}
            onSort={lp.setSort} onPage={lp.setPage} loading={history.isLoading} error={history.error} onRetry={() => void history.refetch()} emptyText="No changes yet." />
        </>
      )}
    </section>
  )
}
