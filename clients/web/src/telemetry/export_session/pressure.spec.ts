import { afterEach, expect, it, vi } from 'vitest'
import { BasicTracerProvider } from '@opentelemetry/sdk-trace-base'
import { SessionProcessor } from './processor'
import { TelemetrySession } from '../action_scope/session'
import { limits } from '../flow_contract/generated'

function fixture(reply: () => Promise<Response>) {
  vi.useFakeTimers()
  const session = new TelemetrySession()
  session.bind('1'.repeat(32), '1')
  const send = vi.fn(reply)
  const processor = new SessionProcessor(session, send)
  const provider = new BasicTracerProvider({ spanProcessors: [processor] })
  function produce(count: number) {
    const tracer = provider.getTracer('test')
    for (let i = 0; i < count; i++) tracer.startSpan('message.send').end()
  }
  return { session, produce, send, processor, provider }
}

afterEach(() => { vi.useRealTimers() })
const accepted = async () => new Response(null, { status: 202 })

it('keeps up with repeated 60-record intervals including an export-health record', async () => {
  const { produce, processor, provider } = fixture(accepted)
  try {
    for (let i = 0; i < 12; i++) {
      produce(59)
      provider.getTracer('test').startSpan('telemetry.export.health').end()
      await vi.advanceTimersByTimeAsync(5000)
    }
    expect(processor.status.dropped).toBe(0)
    expect(processor.status.accepted + processor.status.queued).toBe(720)
    expect(processor.status.queued).toBeLessThan(limits.batch)
  } finally { await provider.shutdown() }
})

it('bounds each drain, keeps partial tails for the next tick and coalesces concurrent calls', async () => {
  const { produce, send, processor, provider } = fixture(accepted)
  try {
    produce(5 * limits.batch + 1)
    await Promise.all([processor.forceFlush(), processor.forceFlush()])
    expect(send).toHaveBeenCalledTimes(4)
    expect(processor.status.queued).toBe(limits.batch + 1)
    await processor.forceFlush()
    expect(send).toHaveBeenCalledTimes(5)
    expect(processor.status.queued).toBe(1)
    await processor.forceFlush()
    expect(processor.status.queued).toBe(0)
  } finally { await provider.shutdown() }
})

it.each([401, 429, 503, 202])('stops draining after status %s or partial acceptance', async status => {
  const { produce, send, processor, provider } = fixture(async () => new Response(null, {
    status, headers: { 'X-Telemetry-Accepted': '15', 'X-Telemetry-Rejected': '1' },
  }))
  try {
    produce(limits.batch * 3)
    const pending = processor.forceFlush()
    await vi.advanceTimersByTimeAsync(4500)
    await pending
    expect(send).toHaveBeenCalledTimes([429, 503].includes(status) ? 3 : 1)
    expect(processor.status.queued).toBe(2 * limits.batch)
  } finally { await provider.shutdown() }
})

it('does not use a delayed second receipt to flush a different account', async () => {
  let finish!: (response: Response) => void
  const { session, produce, send, processor, provider } = fixture(
    () => new Promise(resolve => { finish = resolve }),
  )
  try {
    send.mockResolvedValueOnce(await accepted())
    produce(3 * limits.batch)
    const pending = processor.forceFlush()
    await vi.advanceTimersByTimeAsync(0)
    session.reset()
    session.bind('2'.repeat(32), '1')
    produce(2 * limits.batch)
    finish(await accepted())
    await pending
    expect(send).toHaveBeenCalledTimes(2)
    expect(processor.status.accepted).toBe(limits.batch)
    expect(processor.status.queued).toBe(2 * limits.batch)
  } finally { await provider.shutdown() }
})

it('does not start another batch when the request deadline would cross the next tick', async () => {
  const { produce, send, processor, provider } = fixture(accepted)
  try {
    send.mockImplementationOnce(async () => {
      await new Promise(resolve => setTimeout(resolve, 2100))
      return accepted()
    })
    produce(4 * limits.batch)
    const pending = processor.forceFlush()
    await vi.advanceTimersByTimeAsync(2150)
    await pending
    expect(send).toHaveBeenCalledTimes(1)
  } finally { await provider.shutdown() }
})

it('stops on a retried batch and suppresses extra batches for the next quota window', async () => {
  const { produce, send, processor, provider } = fixture(accepted)
  try {
    produce(5 * limits.batch)
    send.mockResolvedValueOnce(new Response(null, { status: 429 }))
    const pending = processor.forceFlush()
    await vi.advanceTimersByTimeAsync(4500)
    await pending
    expect(send).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(500)
    expect(processor.status.queued).toBe(3 * limits.batch)
    await vi.advanceTimersByTimeAsync(55000)
    produce(3 * limits.batch)
    await processor.forceFlush()
    expect(processor.status.queued).toBe(0)
  } finally { await provider.shutdown() }
})
