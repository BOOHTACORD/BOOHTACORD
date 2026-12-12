import { expect, origin } from '../../client_lifecycle/request.mjs'
import { selectVisibleStream } from '../../critical_client_acceptance/select_stream.mjs'
import { installCapture, restoreCapture } from './capture.mjs'
import { observeAudio, requireFlow } from './audio_witness.mjs'

const DEAFEN = /^\/api\/v1\/voice\/leases\/[^/]+\/deafen\/v1$/
const OFF = 'Выключить удалённый звук'
const ON = 'Включить удалённый звук'

function recordTransition(response, transitions) {
  const request = response.request()
  const url = new URL(response.url())
  if (url.origin !== origin || request.method() !== 'PUT' || !DEAFEN.test(url.pathname)) return
  transitions.push({ path: url.pathname, status: response.status(), body: request.postData() })
}

async function startShare(dock, sender) {
  await dock.getByRole('button', { name: 'Начать демонстрацию экрана', exact: true }).click()
  const setup = sender.getByRole('dialog', { name: 'Демонстрация экрана', exact: true })
  await setup.getByRole('radio', { name: '720p' }).check()
  await setup.getByRole('radio', { name: '30 FPS', exact: true }).check()
  await setup.getByRole('button', { name: 'Начать трансляцию', exact: true }).click()
  await expect(dock.getByRole('button', { name: 'Остановить демонстрацию экрана', exact: true })).toBeEnabled({ timeout: 30000 })
  expect(await sender.evaluate(() => window.__qaScreenAudio.requestedAudio)).toBe(true)
}

async function toggleDeafen(dock, transitions, enabled) {
  await dock.getByRole('button', { name: enabled ? OFF : ON, exact: true }).click()
  const count = enabled ? 1 : 2
  await expect.poll(() => transitions.length).toBe(count)
  const transition = transitions[count - 1]
  expect(transition.status).toBe(204)
  expect(JSON.parse(transition.body)).toEqual({ deafened: enabled })
  await expect(dock.getByRole('button', { name: enabled ? ON : OFF, exact: true })).toBeVisible()
}

export async function runJourney(sender, receiver, stage) {
  const transitions = []
  const onResponse = response => recordTransition(response, transitions)
  receiver.on('response', onResponse)
  const senderDock = sender.getByTestId('voice-dock')
  const receiverDock = receiver.getByTestId('voice-dock')
  const viewer = receiver.locator('.screen-viewer')
  try {
    stage('share-capture')
    await installCapture(sender)
    await startShare(senderDock, sender)
    stage('receiver-preview')
    await receiver.bringToFront()
    await expect(receiver.getByTestId('participant-screen-preview')).toBeVisible({ timeout: 30000 })
    await selectVisibleStream(receiver)
    stage('baseline-screen-audio')
    let track
    await expect.poll(async () => {
      const observed = await observeAudio(receiver)
      if (!observed?.playing || observed.frames === 0) return false
      track = observed.track
      return true
    }, { timeout: 30000 }).toBe(true)
    await requireFlow(receiver, track)
    stage('deafen-ack')
    await toggleDeafen(receiverDock, transitions, true)
    stage('screen-audio-while-deafened')
    await requireFlow(receiver, track)
    stage('undeafen-ack')
    await toggleDeafen(receiverDock, transitions, false)
    expect(transitions[0].path).toBe(transitions[1].path)
    stage('screen-audio-after-deafen')
    await requireFlow(receiver, track)
    stage('open-stream-audio-controls')
    await viewer.locator('.screen-player').hover()
    await expect(viewer.locator('.screen-stage-actions')).toHaveClass(/screen-stage-actions--visible/)
    const openVolume = viewer.getByRole('button', { name: 'Открыть регулировку громкости трансляции', exact: true })
    if (await openVolume.isVisible()) await openVolume.click()
    stage('click-stream-mute')
    await viewer.getByRole('button', { name: 'Выключить звук трансляции', exact: true }).click()
    stage('verify-muted-stream-still-receives')
    await requireFlow(receiver, track, true)
    stage('click-stream-unmute')
    await viewer.getByRole('button', { name: 'Включить звук трансляции', exact: true }).click()
    stage('verify-stream-unmuted')
    await requireFlow(receiver, track)
    stage('stop-screen')
    await senderDock.getByRole('button', { name: 'Остановить демонстрацию экрана', exact: true }).click()
    await expect.poll(() => sender.evaluate(() => {
      const tracks = window.__qaScreenAudio.stream.getTracks()
      return tracks.length === 2 && tracks.every(item => item.readyState === 'ended')
    })).toBe(true)
    return { deafenAck: 204, undeafenAck: 204, sameReceivingTrack: true, energyInAllPhases: true, explicitStreamMute: true, tracksEnded: true }
  } finally {
    receiver.off('response', onResponse)
    await restoreCapture(sender)
  }
}
