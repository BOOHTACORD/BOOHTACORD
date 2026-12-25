import { expect, it, vi } from 'vitest'
import { VoiceVolumePreferences } from './preferences'
import { createVoiceVolumeControls } from './controls'
import { createParticipantVolumeSurfaceActions } from './surface_actions'
import type { RemoteParticipantCard } from '../remote_participant_controller'

function card(accountId: string | null, id: string, name?: string): RemoteParticipantCard {
  return { accountId, id, name, microphoneMuted: false, deafened: false, speaking: false }
}
function harness(initial: RemoteParticipantCard[]) {
  let cards = initial.slice()
  let changed: () => void = () => undefined
  const saved = new Map<string, string>()
  const prefs = new VoiceVolumePreferences({ getItem: key => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value) } })
  const remote = { setVolume: vi.fn() }
  const controls = createVoiceVolumeControls(
    { participantCards: () => ({ cards: () => cards.slice(), onChange: (listener: () => void) => { changed = listener; return () => { changed = () => undefined } } }), remoteVoices: () => remote as never, screenViewer: () => null },
    async () => ({ accountId: 'owner' }), prefs)
  return { controls, remote, roster: (next: RemoteParticipantCard[]) => { cards = next.slice(); changed() } }
}

it('applies a surface action minted from the rendered row to exactly that account', async () => {
  const { controls, remote } = harness([card('acc-a', 'sid-a', 'Alice'), card('acc-b', 'sid-b', 'Carol')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  actions.set(controls.participants.value[0], 135)
  expect(remote.setVolume).toHaveBeenCalledWith('sid-a', 135)
  expect(controls.participants.value[0].volume).toBe(135)
  expect(controls.participants.value[1].volume).toBe(100)
  controls.dispose()
})
it('refuses a rendered row without an account', async () => {
  const { controls, remote } = harness([card(null, 'guest')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  const calls = remote.setVolume.mock.calls.length
  expect(() => actions.set(controls.participants.value[0], 135)).not.toThrow()
  expect(controls.participants.value[0].volume).toBe(100)
  expect(remote.setVolume).toHaveBeenCalledTimes(calls)
  controls.dispose()
})
it('never re-targets a replaced account under the same session', async () => {
  const { controls, remote, roster } = harness([card('acc-a', 'sid-a', 'Alice')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  const held = controls.participants.value[0]
  roster([card('acc-b', 'sid-a', 'Carol')])
  const calls = remote.setVolume.mock.calls.length
  actions.set(held, 135); actions.restore(held); actions.reset(held)
  expect(remote.setVolume).toHaveBeenCalledTimes(calls)
  expect(controls.participants.value[0].volume).toBe(100)
  controls.dispose()
})
it('refuses a departed participant held row', async () => {
  const { controls, remote, roster } = harness([card('acc-a', 'sid-a', 'Alice')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  const held = controls.participants.value[0]
  roster([])
  const calls = remote.setVolume.mock.calls.length
  actions.set(held, 135); actions.restore(held); actions.reset(held)
  expect(remote.setVolume).toHaveBeenCalledTimes(calls)
  controls.dispose()
})
it('applies through the current row after the same account reconnects under a new session', async () => {
  const { controls, remote, roster } = harness([card('acc-a', 'sid-a', 'Alice')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  roster([card('acc-a', 'sid-b', 'Alice')])
  actions.set(controls.participants.value[0], 135)
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-b', 135)
  expect(controls.participants.value[0].volume).toBe(135)
  controls.dispose()
})
it('mutes, restores and resets the minted row through the guarded path', async () => {
  const { controls, remote } = harness([card('acc-a', 'sid-a', 'Alice')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  const row = () => controls.participants.value[0]
  actions.set(row(), 135)
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 135)
  actions.set(row(), 0)
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 0)
  actions.restore(row())
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 135)
  actions.reset(row())
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 100)
  expect(controls.participants.value[0].volume).toBe(100)
  controls.dispose()
})
it('never re-mints the target at invocation; the action carries the render stamp', async () => {
  const { controls, remote } = harness([card('acc-a', 'sid-a', 'Alice')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  const row = controls.participants.value[0]
  const mintSpy = vi.spyOn(controls, 'participantTarget')
  actions.set(row, 135)
  expect(mintSpy).not.toHaveBeenCalled()
  expect(remote.setVolume).toHaveBeenCalledWith('sid-a', 135)
  controls.dispose()
})
it('passes the very token object stamped on the rendered row to the guarded action', async () => {
  const { controls } = harness([card('acc-a', 'sid-a', 'Alice')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  const row = controls.participants.value[0]
  const setSpy = vi.spyOn(controls, 'setParticipantVolume')
  actions.set(row, 135)
  expect(setSpy).toHaveBeenCalledTimes(1)
  expect(setSpy.mock.calls[0][0]).toBe(row.token)
  controls.dispose()
})
it('keeps a stamp minted under a previous owner epoch and lets the guard refuse it', async () => {
  const { controls, remote } = harness([card('acc-a', 'sid-a', 'Alice')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  const stale = controls.participants.value[0]
  controls.stop()
  await controls.start()
  const calls = remote.setVolume.mock.calls.length
  actions.set(stale, 135); actions.restore(stale); actions.reset(stale)
  expect(remote.setVolume).toHaveBeenCalledTimes(calls)
  controls.dispose()
})
it('refuses a row the view never stamped instead of re-minting from the current epoch', async () => {
  const { controls, remote } = harness([card('acc-a', 'sid-a', 'Alice')])
  await controls.start()
  const actions = createParticipantVolumeSurfaceActions(() => controls)
  const mintSpy = vi.spyOn(controls, 'participantTarget')
  const calls = remote.setVolume.mock.calls.length
  const unstamped = { ...controls.participants.value[0], token: null }
  actions.set(unstamped, 135); actions.restore(unstamped); actions.reset(unstamped)
  expect(mintSpy).not.toHaveBeenCalled()
  expect(remote.setVolume).toHaveBeenCalledTimes(calls)
  controls.dispose()
})