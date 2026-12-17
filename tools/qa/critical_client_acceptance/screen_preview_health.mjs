import assert from 'node:assert/strict'
import { origin } from '../client_lifecycle/request.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PREVIEW_READ_PATH = /^\/api\/v1\/voice\/screen-previews\/v1\/leases\/([^/]+)\/([^/]+)$/
const RECENT_OBSERVATION_LIMIT = 64

const healthy = row => row.status === 200 && row.method === 'GET' && row.authenticated && row.jpeg &&
  Number.isSafeInteger(row.revision) && row.revision > 0

// Diagnostic history is bounded. Keep the healthy baseline and exact fault witnesses
// separately so a long soak or a request burst cannot evict acceptance evidence.
export function observeScreenPreviewHealth(page, leaseId = null) {
  assert.ok(leaseId === null || typeof leaseId === 'string' && UUID.test(leaseId), 'l10-preview-outage: invalid target lease')
  const observations = []
  let targetPath = null, targetChanged = false, closed = false
  let latestHealthy = null, fault = null

  function record(row) {
    observations.push(row)
    if (observations.length > RECENT_OBSERVATION_LIMIT) observations.shift()
    if (healthy(row)) latestHealthy = row
    if (!fault) return
    if (row.method === 'GET' && row.status === 503 && row.at >= fault.activatedAt &&
        (fault.removedAt === null || row.at <= fault.removedAt)) {
      fault.firstFaultAt ??= row.at
      fault.count += 1
    }
    if (fault.removedAt !== null && row.at >= fault.removedAt && healthy(row) && row.revision > fault.baselineRevision) {
      fault.recovered = row
    }
  }

  const listener = async response => {
    try {
      const url = new URL(response.url())
      if (url.origin !== origin) return
      const match = PREVIEW_READ_PATH.exec(url.pathname)
      if (!match || !UUID.test(match[1]) || !UUID.test(match[2])) return
      if (leaseId !== null && match[1] !== leaseId) return
      const path = `/api/v1/voice/screen-previews/v1/leases/${match[1]}/${match[2]}`
      if (targetPath === null) targetPath = path
      else if (targetPath !== path) targetChanged = true
      const at = performance.now(), request = response.request(), headers = response.headers()
      const authenticated = response.status() === 200 && Boolean(await request.headerValue('cookie'))
      if (closed) return
      record({ status: response.status(), method: request.method(), at, authenticated, revision: Number(headers['x-screen-preview-revision']),
        jpeg: String(headers['content-type'] ?? '').split(';')[0].trim() === 'image/jpeg' })
    } catch { /* Observations contain only bounded, content-free diagnostic fields. */ }
  }

  page.on('response', listener)
  return {
    observations,
    targetPath: () => targetPath,
    get targetChanged() { return targetChanged },
    get latestHealthy() { return latestHealthy },
    get firstFaultAt() { return fault?.firstFaultAt ?? null },
    get fault503Count() { return fault?.count ?? 0 },
    get recovered() { return fault?.recovered ?? null },
    beginFault(activatedAt, baselineRevision) {
      assert.equal(fault, null, 'l10-preview-outage: duplicate observation window')
      fault = { activatedAt, baselineRevision, removedAt: null, firstFaultAt: null, count: 0, recovered: null }
    },
    endFault(removedAt) {
      assert.ok(fault && fault.removedAt === null, 'l10-preview-outage: expected active observation window')
      fault.removedAt = removedAt
    },
    close() {
      closed = true
      page.off('response', listener)
    },
  }
}
