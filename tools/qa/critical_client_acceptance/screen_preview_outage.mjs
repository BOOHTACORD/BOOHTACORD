import assert from 'node:assert/strict'
import { expect, origin } from '../client_lifecycle/request.mjs'
export { observeScreenPreviewHealth } from './screen_preview_health.mjs'

// The opt-in outage rides the healthy preview refresh path; only sanitized statuses, numeric revisions, counters and monotonic times are logged.
let activated = false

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
  const baseline = health.latestHealthy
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
    health.beginFault(activatedAt, baseline.revision)
    console.log('stage=l10-preview-outage-fault-active:activations=1;baselineRevision=' + baseline.revision + ';elapsedMs=' + elapsed())
    await expect.poll(() => (health.targetChanged ? 'target-changed' : health.firstFaultAt !== null ? 'observed' : 'pending'), { timeout: 45000, intervals: [250] }).toBe('observed')
    firstFaultAt = health.firstFaultAt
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
    if (activatedAt) health.endFault(removedAt)
    console.log('stage=l10-preview-outage-fault-removed:injected503=' + fulfilled + ';elapsedMs=' + elapsed())
  }
  assert.ok(fulfilled > 0, 'l10-preview-outage: no 503 was actually fulfilled')
  await expect.poll(() => (health.targetChanged ? 'target-changed' : health.recovered ? 'recovered' : 'pending'), { timeout: 180000, intervals: [500] }).toBe('recovered')
  const recovery = health.recovered
  await expect.poll(() => img.evaluate(async (image, previousSrc) => {
    if (!image.complete || image.naturalWidth === 0 || image.getAttribute('src') === previousSrc) return false
    try { await image.decode(); return true } catch { return false }
  }, srcBefore), { timeout: 30000, intervals: [250] }).toBe(true)
  console.log('stage=l10-preview-outage-recovered:status=200;revision=' + recovery.revision + ';faultTo503Ms=' + Math.round(firstFaultAt - activatedAt) + ';recoveryMs=' + elapsed())
  console.log('stage=l10-preview-outage-complete:activations=1;injected503=' + fulfilled + ';observed503=' + health.fault503Count)
  return { activations: 1, injected503: fulfilled, baselineRevision: baseline.revision, recoveredRevision: recovery.revision,
    ...(sampleControl ? { controlDecoded: controlAfter.decoded - controlBefore.decoded, controlRendered: controlAfter.rendered - controlBefore.rendered } : {}) }
}
