import { useQuery } from '@tanstack/react-query'
import { api, qs } from '@/lib/api-client'

export interface Summary {
  signups: number
  active_users: number
  pending_verifications: number
  open_reports: number
  sla_breaches: number
  matches: number
  revenue?: number // only sent to SuperAdmin
}
export interface TrendPoint { date: string; signups: number; matches: number }

export const RANGES = [7, 30, 90] as const
export type Range = (typeof RANGES)[number]

// Queue counts refresh every 30 seconds
export const useSummary = (range: Range) =>
  useQuery({ queryKey: ['analytics', 'summary', range], queryFn: () => api<Summary>('GET', `/analytics/summary${qs({ range })}`), refetchInterval: 30_000 })

export const useTrends = (range: Range) =>
  useQuery({ queryKey: ['analytics', 'trends', range], queryFn: () => api<{ items: TrendPoint[] }>('GET', `/analytics/trends${qs({ range })}`) })
