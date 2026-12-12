import { randomBytes } from 'node:crypto'
import { expect, origin } from '../../client_lifecycle/request.mjs'

export async function samplingControlTrace(page) {
  const trace = randomBytes(16).toString('hex')
  const parent = randomBytes(8).toString('hex')
  const code = await page.evaluate(async ({ origin, trace, parent }) => {
    if (location.origin !== origin || origin !== 'https://localhost:4810') throw new Error('private-loopback-only')
    const response = await fetch('/api/v1/me', {
      redirect: 'error',
      headers: { traceparent: '00-' + trace + '-' + parent + '-01' },
    })
    await response.body?.cancel()
    return response.status
  }, { origin, trace, parent })
  expect(code).toBe(200)
  return { trace, parent }
}
