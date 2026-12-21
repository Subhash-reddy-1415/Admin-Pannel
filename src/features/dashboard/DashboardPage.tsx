import { Link, useSearchParams } from 'react-router-dom'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BadgeCheck, Flag, Heart, IndianRupee, Timer, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { StatusBadge } from '@/components/StatusBadge'
import { useAuth } from '@/features/auth/AuthProvider'
import { formatINR } from '@/lib/format'
import { RANGES, useSummary, useTrends, type Range, type Summary } from './api'

function Card({ icon: Icon, label, value, to, badge }: { icon: LucideIcon; label: string; value: string; to?: string; badge?: React.ReactNode }) {
  const body = (
    <>
      <div className="mb-2 flex items-center gap-2 text-muted"><Icon size={16} aria-hidden /> {label}</div>
      <p className="text-[24px] font-semibold">{value}</p>
      {badge && <div className="mt-1 text-[12px]">{badge}</div>}
    </>
  )
  const cls = 'rounded-card border border-border bg-card p-4'
  return to ? <Link to={to} className={`${cls} block hover:border-primary`}>{body}</Link> : <div className={cls}>{body}</div>
}

function Cards({ s, showRevenue }: { s: Summary; showRevenue: boolean }) {
  const num = (n: number) => new Intl.NumberFormat('en-IN').format(n)
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card icon={UserPlus} label="Signups" value={num(s.signups)} />
      <Card icon={Users} label="Active users" value={num(s.active_users)} />
      <Card icon={BadgeCheck} label="Pending verifications" value={num(s.pending_verifications)} to="/verification" badge={<StatusBadge tone="warning">Waiting for review</StatusBadge>} />
      <Card icon={Flag} label="Open reports" value={num(s.open_reports)} to="/reports" />
      <Card icon={Timer} label="SLA breaches" value={num(s.sla_breaches)} to="/reports"
        badge={s.sla_breaches > 0 ? <StatusBadge tone="destructive">Past deadline</StatusBadge> : <StatusBadge tone="success">On track</StatusBadge>} />
      <Card icon={Heart} label="Matches" value={num(s.matches)} />
      {showRevenue && s.revenue !== undefined && <Card icon={IndianRupee} label="Revenue" value={formatINR(s.revenue)} />}
    </div>
  )
}

export function DashboardPage() {
  const { can } = useAuth()
  const [params, setParams] = useSearchParams()
  const r = Number(params.get('range'))
  const range: Range = (RANGES as readonly number[]).includes(r) ? (r as Range) : 30 // held in the URL
  const summary = useSummary(range)
  const trends = useTrends(range)

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-semibold">Dashboard</h1>
        <label className="flex items-center gap-2 text-muted">
          Date range
          <select value={range} onChange={(e) => setParams({ range: e.target.value })} className="h-9 rounded-control border border-border bg-card px-2 text-foreground">
            {RANGES.map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
        </label>
      </div>

      {summary.isPending && <p role="status" aria-busy="true" className="text-muted">Loading numbers…</p>}
      {summary.isError && (
        <div role="alert" className="rounded-card border border-destructive p-4">
          <p className="mb-2 text-destructive">The numbers could not be loaded.</p>
          <button onClick={() => void summary.refetch()} className="h-9 rounded-control border border-border px-3">Try again</button>
        </div>
      )}
      {summary.data && <Cards s={summary.data} showRevenue={can('payments.read')} />}

      <div className="rounded-card border border-border bg-card p-4">
        <h2 className="mb-3 text-[16px] font-semibold">Signups and matches per day</h2>
        {trends.isPending && <p role="status" className="text-muted">Loading chart…</p>}
        {trends.isError && <p role="alert" className="text-destructive">The chart could not be loaded.</p>}
        {trends.data && trends.data.items.length === 0 && <p className="text-muted">No activity in this period yet.</p>}
        {trends.data && trends.data.items.length > 0 && (
          <div className="h-72" role="img" aria-label="Line chart of daily signups and matches">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trends.data.items}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis stroke="var(--muted-foreground)" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--foreground)' }} />
                <Legend />
                <Line type="monotone" dataKey="signups" name="Signups" stroke="var(--primary)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="matches" name="Matches" stroke="var(--premium)" strokeWidth={2} strokeDasharray="6 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  )
}
