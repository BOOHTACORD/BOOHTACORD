import { expect, it, vi } from 'vitest'
import { grafanaReader } from './grafana'

const base = 'http://127.0.0.1:24300'
const id = 'a'.repeat(32)

it('routes metadata and traces to the same loopback Grafana without redirects', async () => {
  const dispose = vi.fn()
  const get = vi.fn(async () => ({ status: () => 200, json: async () => ({}), dispose }))
  const reader = grafanaReader(base, get)
  await reader.dashboard()
  await reader.datasource()
  await reader.trace(id)
  const options = { maxRedirects: 0, failOnStatusCode: false, timeout: 5000 }
  expect(get.mock.calls).toEqual([
    [base + '/api/dashboards/uid/boohtacord-traces', options],
    [base + '/api/datasources/uid/boohtacord_tempo', options],
    [base + '/api/datasources/proxy/uid/boohtacord_tempo/api/traces/' + id, options],
  ])
  expect(dispose).toHaveBeenCalledTimes(3)
})

it('rejects redirects and failed requests without printing URLs or trace contents', async () => {
  const dispose = vi.fn()
  const json = vi.fn()
  for (const get of [
    async () => ({ status: () => 302, json, dispose }),
    async () => { throw new Error(base + '/' + id) },
    async () => ({ status: () => 200, json: async () => { throw new Error(id) }, dispose }),
  ]) {
    await expect(grafanaReader(base, get).trace(id)).rejects.toThrow(/^Grafana QA request failed or returned invalid JSON$/)
  }
  expect(json).not.toHaveBeenCalled()
  expect(dispose).toHaveBeenCalledTimes(2)
})
