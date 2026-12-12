import assert from 'node:assert/strict'
import { expect, origin } from '../client_lifecycle/request.mjs'

// The opt-in outage rides the healthy preview refresh path; only sanitized statuses, numeric revisions, counters and monotonic times are logged.
let activated = false

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PREVIEW_READ_PATH = /^\/api\/v1\/voice\/screen-previews\/v1\/leases\/([^/]+)\/([^/]+)$/

// Record one exact lease and generation without logging either identifier.
export function observeScreenPreviewHealth(page, leaseId = null) {
  assert.ok(leaseId === null || typeof leaseId === 'string' && UUID.test(leaseId), 'l10-preview-outage: invalid target lease')
  const observations = []
  let targetPath = null
  let targetChanged = false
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
      observations.push({ status: response.status(), method: request.method(), at, authenticated, revision: Number(headers['x-screen-preview-revision']),
        jpeg: String(headers['content-type'] ?? '').split(';')[0].trim() === 'image/jpeg' })
    } catch { /* Keep observations bounded and content-free. */ }
  }
  page.on('response', listener)
  return { observations, targetPath: () => targetPath, get targetChanged() { return targetChanged }, close() { page.off('response', listener) } }
}

// Publisher continuity is actual outbound video RTP from window.__qaPeers, never the sender-local video element.
async function samplePublisherVideo(sender) {
  const sample = await sender.evaluate(async () => {
    let packetsSent = 0, framesEncoded = 0, video = 0
    for (const peer of window.__qaPeers ?? []) {
      let report
      try { report = await peer.getStats() } catch { continue }
      report.forEach(row => {
        if (row.type !== 'outbound-rtp' || (row.kind !== 'video' && row.mediaType !== 'video')) return
        video += 1
        if (typeof row.packetsSent === 'number') packetsSent += row.packetsSent
        if (typeof row.framesEncoded === 'number') framesEncoded += row.framesEncoded
      })
    }
    return { packetsSent, framesEncoded, video }
  })
  assert.ok(sample.video > 0, 'l10-preview-outage: no outbound video RTP in window.__qaPeers')
  return sample
}

export async function verifyScreenPreviewOutage(receiver, sender, health, options = {}) {
  assert.equal(origin, 'https://localhost:4810', 'the opt-in outage is restricted to the disposable origin')
  assert.ok(!activated, 'l10-preview-outage: duplicate activation rejected')
  activated = true
  const { image, sampleControl } = options ?? {}
  const startedAt = performance.now()
  const elapsed = () => Math.round(performance.now() - startedAt)
  const healthy = o => o.status === 200 && o.method === 'GET' && o.authenticated && o.jpeg && Number.isSafeInteger(o.revision) && o.revision > 0
  const observed503 = mark => health.observations.filter(o => o.status === 503 && o.method === 'GET' && o.at >= mark)
  const baseline = health.observations.filter(healthy).at(-1)
  assert.ok(baseline, 'l10-preview-outage: no healthy authenticated preview read observed')
  const targetPath = health.targetPath()
  assert.ok(targetPath && !health.targetChanged, 'l10-preview-outage: expected one stable preview pathname')
  const img = image ?? receiver.getByTestId('participant-screen-preview').locator('img')
  await expect(img).toBeVisible({ timeout: 15000 })
  await expect.poll(() => img.evaluate(image => image.complete && image.naturalWidth > 0), { timeout: 15000 }).toBe(true)
  const srcBefore = await img.getAttribute('src')
  assert.ok(srcBefore, 'l10-preview-outage: no pre-fault image to retain')
  const pattern = new RegExp('^' + origin.replace(/\./g, '\\.') + targetPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\?.*)?$')
  let active = false, fulfilled = 0, activatedAt = 0, removedAt = 0, firstFaultAt = 0, atFault = null, controlBefore = null, controlAfter = null, during = null
  const handler = async route => {
    if (!active || route.request().method() !== 'GET') return route.fallback()
    atFault ??= Promise.all([samplePublisherVideo(sender), sampleControl?.()])
    await atFault
    fulfilled += 1
    return route.fulfill({ status: 503 })
  }
  try {
    await receiver.route(pattern, handler)
    active = true
    activatedAt = performance.now()
    console.log('stage=l10-preview-outage-fault-active:activations=1;baselineRevision=' + baseline.revision + ';elapsedMs=' + elapsed())
    await expect.poll(() => (health.targetChanged ? 'target-changed' : observed503(activatedAt).length > 0 ? 'observed' : 'pending'), { timeout: 45000, intervals: [250] }).toBe('observed')
    firstFaultAt = observed503(activatedAt)[0].at
    assert.ok(firstFaultAt >= activatedAt, 'l10-preview-outage: the observed 503 predates the activation')
    console.log('stage=l10-preview-outage-503-observed:status=503;elapsedMs=' + Math.round(firstFaultAt - startedAt))
    await expect(img).toBeVisible({ timeout: 5000 })
    assert.ok(await img.evaluate((image, previousSrc) => image.complete && image.naturalWidth > 0 && image.getAttribute('src') === previousSrc, srcBefore), 'l10-preview-outage: the pre-fault decoded image was not retained during the outage')
    console.log('stage=l10-preview-outage-image-retained:decoded=1;unchanged=1;elapsedMs=' + elapsed())
    const [publisherBefore, controllerBefore] = await atFault
    await expect.poll(async () => { during = await samplePublisherVideo(sender); return during.packetsSent > publisherBefore.packetsSent && during.framesEncoded > publisherBefore.framesEncoded }, { timeout: 5000 }).toBe(true)
    console.log('stage=l10-preview-outage-publisher-rtp:packetsSent=+' + (during.packetsSent - publisherBefore.packetsSent) + ';framesEncoded=+' + (during.framesEncoded - publisherBefore.framesEncoded) + ';elapsedMs=' + elapsed())
    if (sampleControl) {
      controlBefore = controllerBefore; await expect.poll(async () => { controlAfter = await sampleControl(); return controlAfter.decoded > controlBefore.decoded && controlAfter.rendered > controlBefore.rendered }, { timeout: 15000 }).toBe(true)
      console.log('stage=l10-preview-outage-control-frames:decoded=+' + (controlAfter.decoded - controlBefore.decoded) + ';rendered=+' + (controlAfter.rendered - controlBefore.rendered) + ';elapsedMs=' + elapsed())
    }
  } finally {
    active = false
    await receiver.unroute(pattern, handler)
    removedAt = performance.now()
    console.log('stage=l10-preview-outage-fault-removed:injected503=' + fulfilled + ';elapsedMs=' + elapsed())
  }
  assert.ok(fulfilled > 0, 'l10-preview-outage: no 503 was actually fulfilled')
  const recovered = () => health.observations.filter(o => healthy(o) && o.at >= removedAt && o.revision > baseline.revision)
  await expect.poll(() => (health.targetChanged ? 'target-changed' : recovered().length > 0 ? 'recovered' : 'pending'), { timeout: 180000, intervals: [500] }).toBe('recovered')
  const recovery = recovered().at(-1)
  await expect.poll(() => img.evaluate(async (image, previousSrc) => {
    if (!image.complete || image.naturalWidth === 0 || image.getAttribute('src') === previousSrc) return false
    try { await image.decode(); return true } catch { return false }
  }, srcBefore), { timeout: 30000, intervals: [250] }).toBe(true)
  console.log('stage=l10-preview-outage-recovered:status=200;revision=' + recovery.revision + ';faultTo503Ms=' + Math.round(firstFaultAt - activatedAt) + ';recoveryMs=' + elapsed())
  console.log('stage=l10-preview-outage-complete:activations=1;injected503=' + fulfilled + ';observed503=' + observed503(activatedAt).filter(o => o.at <= removedAt).length)
  return { activations: 1, injected503: fulfilled, baselineRevision: baseline.revision, recoveredRevision: recovery.revision,
    ...(sampleControl ? { controlDecoded: controlAfter.decoded - controlBefore.decoded, controlRendered: controlAfter.rendered - controlBefore.rendered } : {}) }
}
