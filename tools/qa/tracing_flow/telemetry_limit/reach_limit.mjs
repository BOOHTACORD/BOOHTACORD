import { expect, origin } from '../../client_lifecycle/request.mjs'

const LOOPBACK = 'https://localhost:4810'

export async function reachTelemetryLimit(page) {
  if (origin !== LOOPBACK || new URL(page.url()).origin !== LOOPBACK || process.env.QA_PRIVATE_PIPE !== '1') {
    throw new Error('private-loopback-only')
  }
  // Empty OTLP requests exercise only the local limiter; no spans reach Collector.
  const result = await page.evaluate(async () => {
    const end = performance.now() + 18000
    for (let count = 1; count <= 121 && performance.now() < end; count++) {
      const response = await fetch('/api/v1/telemetry/traces', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
        headers: { 'Content-Type': 'application/x-protobuf', 'X-Client-Platform': 'web' },
        body: new Uint8Array(0),
      })
      const status = response.status
      const retryAfter = Number(response.headers.get('Retry-After'))
      await response.body?.cancel()
      if (status !== 400) return { count, status, retryAfter }
    }
    return { status: 0 }
  })
  if (result.status !== 429) throw new Error('rate-status-' + result.status)
  expect(result.retryAfter).toBeGreaterThanOrEqual(20)
  expect(result.retryAfter).toBeLessThanOrEqual(60)
  return result
}
