import { origin } from '../../client_lifecycle/request.mjs'

export function observeArrival(page) {
  let destination
  let notification = 'no-notice'
  let status = 'no-request'
  const destinationRequests = []
  const accepted = new Set()

  page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
    try {
      const event = JSON.parse(payload.toString())
      if (event.kind !== 'voice.lease_revoked' || event.payload?.reason !== 'AFK_MOVE') return
      notification = event.payload.target_channel_id === destination ? 'destination-notice' : 'other-notice'
    } catch { /* Non-JSON frames do not satisfy the witness. */ }
  }))
  page.on('response', response => {
    if (response.request().method() !== 'POST') return
    if (response.url() === origin + '/api/v1/voice/channels/' + destination + '/leases') {
      status = response.status() === 201 ? 'lease-created' : response.status() < 500 ? 'lease-rejected' : 'lease-error'
      if (response.status() === 201) destinationRequests.push(response.request().headers().traceparent)
    }
    if (response.url() !== origin + '/api/v1/telemetry/traces' || response.status() !== 202) return
    const body = response.request().postDataBuffer()
    for (const key of destinationRequests) {
      const trace = key?.split('-')[1]
      if (trace && body?.includes(Buffer.from(trace, 'hex'))) accepted.add(key)
    }
  })
  return {
    configure(id) { destination = id },
    accepted() {
      return destinationRequests.length === 1 && accepted.has(destinationRequests[0])
        ? destinationRequests[0] : null
    },
    diagnostic() { return notification + '-' + status },
  }
}
