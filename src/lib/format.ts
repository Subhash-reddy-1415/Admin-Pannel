const IST = 'Asia/Kolkata'

/** Store UTC, show IST. */
export function formatDateTimeIST(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', { timeZone: IST, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) + ' IST'
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount)
}

export function formatDateIST(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', { timeZone: IST, dateStyle: 'medium' }).format(new Date(iso))
}

/** "3 days", "5 hours", "20 minutes": how long something has been waiting. */
export function formatWaiting(iso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000))
  if (mins >= 2880) return `${Math.floor(mins / 1440)} days`
  if (mins >= 120) return `${Math.floor(mins / 60)} hours`
  if (mins >= 60) return '1 hour'
  return `${mins} ${mins === 1 ? 'minute' : 'minutes'}`
}

/** "1h 12m", "45m", "2d 3h": a span of time for SLA clocks. */
export function formatDuration(ms: number): string {
  const mins = Math.floor(Math.abs(ms) / 60_000)
  if (mins >= 2880) return `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h`
  if (mins >= 60) return `${Math.floor(mins / 60)}h ${mins % 60}m`
  return `${mins}m`
}
