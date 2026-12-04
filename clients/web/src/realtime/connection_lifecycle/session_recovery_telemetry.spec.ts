import { trace } from '@opentelemetry/api'
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'
import { afterEach, expect, it, vi } from 'vitest'
import { createSessionRecovery } from './session_recovery'
import { telemetrySession } from '../../telemetry/action_scope/session'

afterEach(() => { telemetrySession.reset(); trace.disable(); vi.unstubAllGlobals(); vi.useRealTimers() })

function capture() {
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  trace.setGlobalTracerProvider(provider)
  return { exporter, provider }
}
function terminal(exporter: InMemorySpanExporter) {
  return exporter.getFinishedSpans().filter(s => s.name === 'realtime.session_check' && s.attributes['app.flow.record'] === 'terminal')
}

it.each([
  { check: async () => true, outcome: 'success', reason: 'none', expired: false },
  { check: async () => false, outcome: 'rejected', reason: 'auth_revoked', expired: true },
  { check: async () => { throw new Error('private response') }, outcome: 'failed', reason: 'session_check_inconclusive', expired: false },
])('records a bounded session-check outcome without changing recovery', async ({ check, outcome, reason, expired }) => {
  const { exporter, provider } = capture(), onExpired = vi.fn(), schedule = vi.fn()
  await createSessionRecovery(check, onExpired, schedule).check(() => true)
  const spans = terminal(exporter)
  expect(spans).toHaveLength(1)
  expect(spans[0].attributes['app.flow.outcome']).toBe(outcome)
  expect(spans[0].attributes['app.flow.reason']).toBe(reason)
  expect(JSON.stringify(spans[0].attributes)).not.toContain('private response')
  expect(onExpired).toHaveBeenCalledTimes(expired ? 1 : 0)
  expect(schedule).toHaveBeenCalledTimes(expired ? 0 : 1)
  await provider.shutdown()
})

it('marks a bounded timeout inconclusive and retries', async () => {
  vi.useFakeTimers()
  const { exporter, provider } = capture(), schedule = vi.fn(), expired = vi.fn()
  const recovery = createSessionRecovery(() => new Promise(() => {}), expired, schedule)
  const pending = recovery.check(() => true)
  await vi.advanceTimersByTimeAsync(10_000); await pending
  expect(terminal(exporter)[0].attributes['app.flow.outcome']).toBe('timeout')
  expect(terminal(exporter)[0].attributes['app.flow.reason']).toBe('session_check_inconclusive')
  expect(schedule).toHaveBeenCalledOnce(); expect(expired).not.toHaveBeenCalled()
  await provider.shutdown()
})

it('cancels a superseded check without scheduling a stale retry', async () => {
  const { exporter, provider } = capture(), schedule = vi.fn()
  let current = true
  const recovery = createSessionRecovery(() => new Promise(() => {}), vi.fn(), schedule)
  const pending = recovery.check(() => current)
  current = false; recovery.cancel(); await pending
  expect(terminal(exporter)[0].attributes['app.flow.outcome']).toBe('superseded')
  expect(schedule).not.toHaveBeenCalled()
  await provider.shutdown()
})

it('does not attach a rejected check to a reset telemetry session after a real 401', async () => {
  const { exporter, provider } = capture(), expired = vi.fn(), schedule = vi.fn()
  telemetrySession.bind('1'.repeat(32), '1')
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })))
  await createSessionRecovery(undefined, expired, schedule).check(() => true)
  expect(expired).toHaveBeenCalledOnce(); expect(schedule).not.toHaveBeenCalled()
  expect(telemetrySession.snapshot().binding).toBeNull()
  expect(terminal(exporter).some(s => s.attributes['app.flow.reason'] === 'auth_revoked')).toBe(false)
  await provider.shutdown()
})
