import assert from 'node:assert/strict'
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { channel, chromium, expect, origin } from '../../../qa/client_lifecycle/request.mjs'
import { connected } from '../../../qa/critical_client_acceptance/media_connected.mjs'
import { openActorPages, joinActor, checkActorRoster, leaveActor } from './actors.mjs'
import { publishScreen, selectScreen } from './screens.mjs'
import { observeReconnect } from './reconnect.mjs'
import { runSoak, until } from './soak_clock.mjs'
import { joinSyntheticMicrophone, observeMediaWindows, sampleActor, verifyMediaWindow, verifyVoiceWindow, voiceCounters, writeSyntheticMicrophone } from './media_samples.mjs'
import { preparePreviewOutage, runScheduledFault } from './faults.mjs'
import { watchPreviewFlow } from './preview_flow.mjs'
const SAMPLE_INTERVAL_SECONDS = 15, startedAt = performance.now()
const payload = JSON.parse(readFileSync(0, 'utf8')), { dataset, mode, plan, evidenceDirectory, schedule } = payload
assert.ok(mode === 'soak' || mode === 'diagnostic', 'l10-scenario: unknown mode'); assert.equal(origin, 'https://localhost:4810')
assert.equal(payload.origin, origin, 'l10-scenario: payload origin disagrees with QA_ORIGIN'); assert.equal(dataset.Voice.length, 1); assert.equal(dataset.Accounts.length, 20); assert.equal(plan.rooms.length, 1)
const { members, publishers, subscriptions } = plan.rooms[0]
assert.equal(schedule.profileId, 'L10'); assert.equal(schedule.rooms, 1); assert.equal(schedule.participants, 20); assert.equal(schedule.publishers, 10)
assert.equal(members.length, 20); assert.equal(new Set(members).size, 20); assert.equal(publishers.length, 10)
const edges = schedule.subscriptions; assert.equal(edges.length, 20)
assert.equal(new Set(edges.map(edge => edge[0])).size, 20); assert.equal(new Set(edges.map(edge => edge.join('|'))).size, 20)
assert.ok(edges.every(([viewer, publisher]) => viewer !== publisher && members.includes(viewer) && publishers.includes(publisher)))
assert.ok(publishers.every(publisher => edges.filter(edge => edge[1] === publisher).length === 2)); assert.deepEqual(subscriptions.map(edge => [...edge]), edges)
const phases = schedule.phasesSeconds
assert.deepEqual(Object.keys(phases).sort(), ['cooldown', 'ramp', 'soak', 'steady', 'warmup']); assert.ok(Object.values(phases).every(value => Number.isInteger(value) && value > 0))
const faultActors = schedule.faultActors; assert.ok(members.includes(faultActors.reconnectTarget) && members.includes(faultActors.controlActor) && publishers.includes(faultActors.reconnectPublisher))
assert.ok(!publishers.includes(faultActors.reconnectTarget) && !publishers.includes(faultActors.controlActor) && faultActors.reconnectTarget !== faultActors.controlActor)
assert.ok(edges.some(([viewer, publisher]) => viewer === faultActors.reconnectTarget && publisher === faultActors.reconnectPublisher))
assert.equal(schedule.faults.length, 2); assert.ok(schedule.faults.every(fault => fault.maxEvents === 1 && fault.atSeconds > 0 && fault.atSeconds < phases.soak))
const targetIndex = members.indexOf(faultActors.reconnectTarget), firstPublisher = publishers[2], previewSenderIndex = members.indexOf(firstPublisher)
const publisherIndexes = publishers.map(publisher => members.indexOf(publisher)); const allIndexes = members.map((_member, index) => index)
const loginFor = member => dataset.Accounts[members.indexOf(member)].Login
const selectedLogins = new Map(edges.map(([viewer, publisher]) => [viewer, loginFor(publisher)]))
const previewViewers = edges.filter(([, publisher]) => publisher === firstPublisher).map(([viewer]) => members.indexOf(viewer))
const previewViewerIndex = previewViewers.find(index => index !== targetIndex), previewControlIndex = previewViewers.find(index => index !== previewViewerIndex)
const event = row => appendFileSync(join(evidenceDirectory, 'events.jsonl'), JSON.stringify({ at: new Date().toISOString(), tMs: Math.round(performance.now() - startedAt), ...row }) + '\n')
console.log = line => appendFileSync(join(evidenceDirectory, 'stages.log'), String(line) + '\n')
const record = (window, row) => {
  const base = { kind: row.kind, window, observedAtMs: Math.round(row.observedAtMs) }
  if (row.fault !== undefined) base.fault = row.fault
  if (row.kind === 'fault-complete') base.receipt = row.data
  event(base)
  if (Array.isArray(row.data)) for (const [ordinal, data] of row.data.entries()) appendFileSync(join(evidenceDirectory, 'samples.jsonl'), JSON.stringify({ at: new Date().toISOString(), tMs: Math.round(performance.now() - startedAt), ...base, ordinal: ordinal + 1, ...data }) + '\n')
}
const verifySelection = async (page, login) => { await expect(page.locator('.screen-stage-label:visible')).toContainText(`Экран ${login}`); await expect(page.locator('video.screen-player:visible')).toHaveCount(1) }
const phase = (name, scheduledSeconds, measuredMs) => event({ kind: 'phase', phase: name, scheduledSeconds, measuredSeconds: Math.round(measuredMs) / 1000 })
event({ kind: 'start', mode, phases, faults: schedule.faults.map(({ kind, atSeconds, maxEvents }) => ({ kind, atSeconds, maxEvents })) })
const microphone = writeSyntheticMicrophone(evidenceDirectory, 4)
const browser = await chromium.launch({ headless: true, args: ['--allow-loopback-in-peer-connection', '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${microphone}`] })
let pages = null, target = null, control = null; const previewFlows = new Map()
try {
  pages = await openActorPages(browser, dataset.Accounts, async (page, index) => {
    if (members[index] === faultActors.reconnectTarget) target = await observeReconnect(page, true)
    else if (members[index] === faultActors.controlActor) control = await observeReconnect(page, false)
    if (publisherIndexes.includes(index) || index === previewViewerIndex) previewFlows.set(index, watchPreviewFlow(page, index === previewViewerIndex))
  })
  const room = dataset.Voice[0]
  await joinSyntheticMicrophone(pages[0], room, { channel, connected, expect })
  for (const index of [allIndexes.at(-1), ...allIndexes.slice(1, -1)]) await joinActor(pages[index], room, 55000)
  const sampleRoom = () => Promise.all(pages.map((page, index) => sampleActor(page, selectedLogins.get(members[index]))))
  await checkActorRoster(pages[0], room, dataset.Accounts.map(actor => actor.ID))
  const warmupStarted = performance.now()
  const voiceBefore = await Promise.all(pages.map(voiceCounters)); await until(performance.now() + 5000)
  event({ kind: 'voice-window', ...verifyVoiceWindow(voiceBefore, await Promise.all(pages.map(voiceCounters))) })
  await until(warmupStarted + phases.warmup * 1000)
  const warmupMeasured = performance.now() - warmupStarted
  phase('warmup', phases.warmup, warmupMeasured)
  const rampStarted = performance.now()
  const staggerMs = Math.min(6000, (phases.ramp * 1000) / publishers.length)
  for (const [index, publisher] of [...publishers.slice(2), ...publishers.slice(0, 2)].entries()) {
    await until(rampStarted + index * staggerMs)
    event({ kind: 'publish-start', ordinal: members.indexOf(publisher) + 1 })
    await publishScreen(pages[members.indexOf(publisher)], `hsl(${index * 36} 60% 40%)`)
  }
  for (const [viewer, publisher] of [...edges.slice(9), ...edges.slice(0, 9)]) await selectScreen(pages[members.indexOf(viewer)], loginFor(publisher))
  await until(rampStarted + phases.ramp * 1000)
  const rampBefore = await sampleRoom(); await until(performance.now() + 8000)
  verifyMediaWindow(rampBefore, await sampleRoom(), allIndexes, publisherIndexes)
  for (const [viewer, publisher] of edges) await verifySelection(pages[members.indexOf(viewer)], loginFor(publisher))
  const rampMeasured = performance.now() - rampStarted
  phase('ramp', phases.ramp, rampMeasured)
  const preview = await preparePreviewOutage(pages[previewViewerIndex], loginFor(firstPublisher), lease => ({ viewer: previewFlows.get(previewViewerIndex)(lease), sender: previewFlows.get(previewSenderIndex)(lease), publishers: publisherIndexes.map(index => previewFlows.get(index)().starts) }))
  const observeSteady = observeMediaWindows(allIndexes, publisherIndexes)
  const steady = await runSoak({ durationSeconds: phases.steady, sampleIntervalSeconds: SAMPLE_INTERVAL_SECONDS, faults: [] }, {
    sample: () => sampleRoom(), inject: async fault => assert.fail(`l10-scenario: unexpected steady fault ${fault.kind}`),
    record: row => { record('steady', row); observeSteady(row) },
  })
  phase('steady', phases.steady, steady.elapsedMs)
  const observeSoak = observeMediaWindows(allIndexes, publisherIndexes, targetIndex); const faultEvents = new Map()
  const soakContext = { witness: target, control, viewerPage: pages[previewViewerIndex], senderPage: pages[previewSenderIndex], controlPage: pages[previewControlIndex], preview, previewPublisherLogin: loginFor(firstPublisher), publisherLogin: loginFor(faultActors.reconnectPublisher) }
  const soak = await runSoak({ durationSeconds: phases.soak, sampleIntervalSeconds: SAMPLE_INTERVAL_SECONDS, faults: schedule.faults }, {
    sample: () => sampleRoom(),
    inject: async fault => { assert.ok(!faultEvents.has(fault.kind), 'l10-scenario: duplicate fault injection'); const receipt = await runScheduledFault(fault, soakContext); faultEvents.set(fault.kind, 1); return { kind: fault.kind, events: 1, ...receipt } },
    record: row => { record('soak', row); observeSoak(row) },
  })
  phase('soak', phases.soak, soak.elapsedMs)
  const cooldownStarted = performance.now()
  target.close(); control.close()
  for (const index of publisherIndexes) {
    const stop = pages[index].getByTestId('voice-dock').getByRole('button', { name: 'Остановить демонстрацию экрана', exact: true })
    if (await stop.isVisible().catch(() => false)) await stop.click()
  }
  for (const page of pages) await leaveActor(page)
  await checkActorRoster(pages[0], dataset.Voice[0], [])
  await until(cooldownStarted + phases.cooldown * 1000)
  const cooldownMeasured = performance.now() - cooldownStarted
  phase('cooldown', phases.cooldown, cooldownMeasured)
  assert.equal(faultEvents.size, schedule.faults.length)
  process.stdout.write(JSON.stringify({ outcome: 'PASS', graphVerified: true, rosterEmpty: true, phasesCompleted: {
    warmup: Math.ceil(warmupMeasured / 1000), ramp: Math.ceil(rampMeasured / 1000), steady: Math.ceil(steady.elapsedMs / 1000),
    soak: Math.ceil(soak.elapsedMs / 1000), cooldown: Math.ceil(cooldownMeasured / 1000) },
    faults: schedule.faults.map(fault => ({ kind: fault.kind, events: faultEvents.get(fault.kind) })) }) + '\n')
} catch (error) {
  console.error(JSON.stringify({ stage: 'l10-scenario-failed', error: error.name }))
  event({ kind: 'failure', error: error.name, previewStarts: publisherIndexes.map(index => previewFlows.get(index)?.().starts ?? []) })
  process.exitCode = 1
} finally {
  await browser.close()
}
