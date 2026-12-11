import { origin } from '../../../qa/client_lifecycle/request.mjs'

const GENERATE = /^\/api\/v1\/voice\/leases\/([^/]+)\/screen-previews\/v1$/
const READ = /^\/api\/v1\/voice\/screen-previews\/v1\/leases\/([^/]+)\/[^/]+$/

// Keep correlation keys only in browser process memory. The evidence contains numeric counts by stage.
export function watchPreviewFlow(page, watchHints = true) {
  const observations = new Map()
  const observed = lease => {
    if (!observations.has(lease)) observations.set(lease, { start: 0, startStatuses: {}, reads: 0, readStatuses: {}, requestFailures: 0, hints: 0, invalidations: 0 })
    return observations.get(lease)
  }
  const classify = request => {
    const url = new URL(request.url())
    if (url.origin !== origin) return null
    const method = request.method()
    const match = method === 'POST' ? GENERATE.exec(url.pathname) : method === 'GET' ? READ.exec(url.pathname) : null
    return match && { row: observed(match[1]), incoming: method === 'GET' }
  }
  page.on('request', request => {
    const match = classify(request)
    if (match) match.row[match.incoming ? 'reads' : 'start'] += 1
  })
  page.on('response', response => {
    const match = classify(response.request())
    if (!match) return
    const statuses = match.row[match.incoming ? 'readStatuses' : 'startStatuses']
    const status = response.status()
    statuses[status] = (statuses[status] ?? 0) + 1
  })
  page.on('requestfailed', request => {
    const match = classify(request)
    if (match) match.row.requestFailures += 1
  })
  if (watchHints) page.on('websocket', socket => {
    const url = new URL(socket.url())
    if (url.origin !== origin.replace(/^https:/, 'wss:') || url.pathname !== '/api/v1/realtime') return
    socket.on('framereceived', ({ payload }) => {
      let event
      try { event = JSON.parse(String(payload)) } catch { return }
      const lease = event?.payload?.lease_id
      if (typeof lease !== 'string') return
      if (event.kind === 'screen_preview.updated') observed(lease).hints += 1
      if (event.kind === 'screen_preview.invalidated') observed(lease).invalidations += 1
    })
  })
  return lease => ({ exact: observations.get(lease) ?? null,
    hintLeases: [...observations.values()].filter(row => row.hints > 0).length,
    startedLeases: [...observations.values()].filter(row => row.start > 0).length,
    starts: [...observations.values()].filter(row => row.start > 0).map(row => row.startStatuses) })
}
