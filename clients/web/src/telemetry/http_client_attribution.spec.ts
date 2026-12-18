import { afterEach, describe, expect, it, vi } from 'vitest'
import { BasicTracerProvider } from '@opentelemetry/sdk-trace-base'
import { createTracedFetch } from './client_tracing'
import { telemetrySession } from './action_scope/session'

describe('HTTP client diagnostic attribution', () => {
  afterEach(() => {
    telemetrySession.reset()
    vi.unstubAllEnvs()
  })

  it('uses the current binding for ordinary own-origin and failed routine requests', async () => {
    vi.stubEnv('VITE_TELEMETRY_ENABLED', 'true')
    telemetrySession.reset()
    telemetrySession.bind('1'.repeat(32), '1')
    const provider = new BasicTracerProvider()
    const seen: Headers[] = []
    const request = createTracedFetch(provider.getTracer('test'), async (_, init) => {
      seen.push(new Headers(init?.headers))
      return new Response(null, { status: 503 })
    })
    await request('/api/v1/direct-messages', { method: 'POST' })
    await request('/api/v1/voice/leases/viewer/screen-viewers/owner', { method: 'PUT' })
    for (const headers of seen) {
      expect(headers.get('X-Telemetry-Session')).toBe('1'.repeat(32))
      expect(headers.get('X-Client-Platform')).toBe('web')
      expect(headers.get('X-Client-Version')).toBe(__APP_VERSION__)
      expect(headers.has('X-App-Flow')).toBe(false)
    }
    await provider.shutdown()
  })

  it('does not inject claims into external, excluded, unbound or disabled traffic', async () => {
    vi.stubEnv('VITE_TELEMETRY_ENABLED', 'true')
    const provider = new BasicTracerProvider()
    const seen: Headers[] = []
    const request = createTracedFetch(provider.getTracer('test'), async (_, init) => {
      seen.push(new Headers(init?.headers))
      return new Response(null, { status: 204 })
    })
    telemetrySession.reset()
    await request('/api/v1/direct-messages')
    telemetrySession.bind('1'.repeat(32), '1')
    await request('https://outside.invalid/api/v1/direct-messages')
    await request('/api/v1/telemetry/traces')
    telemetrySession.reset()
    await request('/api/v1/direct-messages')
    telemetrySession.bind('2'.repeat(32), '1')
    vi.stubEnv('VITE_TELEMETRY_ENABLED', 'false')
    await request('/api/v1/direct-messages')
    for (const headers of seen) {
      expect(headers.has('X-Client-Platform')).toBe(false)
      expect(headers.has('X-Client-Version')).toBe(false)
      expect(headers.has('X-Telemetry-Session')).toBe(false)
    }
    await provider.shutdown()
  })
})
