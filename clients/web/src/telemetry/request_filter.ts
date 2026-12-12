import { apiBaseUrl } from '../config/runtime'

export function safeMethod(value: string): string {
  const method = value.toUpperCase()
  return ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(method) ? method : 'OTHER'
}

export function shouldTrace(input: RequestInfo | URL): boolean {
  const base = typeof window === 'undefined' ? 'https://example.test' : window.location.origin
  const url = new URL(input instanceof Request ? input.url : String(input), base)
  if (url.origin !== base || !url.pathname.startsWith(`${apiBaseUrl}/`)) return false
  return !new Set(['/health', '/maintenance', '/auth/session', '/telemetry/traces', '/voice/screen-metrics']).has(url.pathname.slice(apiBaseUrl.length))
}
