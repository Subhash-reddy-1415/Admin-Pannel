import { ApiError } from './api-client'

/** Plain-language message for an API failure, following the status table in the documentation. */
export function errorMessage(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Something went wrong. Try again.'
  if (e.status === 403) return 'You do not have permission to do this.'
  if (e.status === 429) return `Too many attempts. Try again in ${e.retryAfterSeconds ?? 60} seconds.`
  if (e.status >= 500) return `The server had a problem.${e.requestId ? ` Request ID: ${e.requestId}.` : ''}`
  return e.message
}

/** Field errors from a 422 response (details: { field: message }). */
export function fieldErrors(e: unknown): Record<string, string> {
  if (e instanceof ApiError && e.status === 422 && e.details) {
    return Object.fromEntries(Object.entries(e.details).map(([k, v]) => [k, String(v)]))
  }
  return {}
}
