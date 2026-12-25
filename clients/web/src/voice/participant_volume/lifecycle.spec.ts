import { expect, it, vi } from 'vitest'
import { VoiceVolumePreferences } from './preferences'
import { createVoiceVolumeControls } from './controls'
it('restores by account across new SID/name, rejoin, logout and another owner', async () => {
  const saved = new Map<string, string>()
  const prefs = new VoiceVolumePreferences({ getItem: key => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value) } })
  let owner = 'owner', id = 'old-sid', name = 'Alice', changed = () => {}
  const remote = { setVolume: vi.fn() }
  const cards = { cards: () => [{ accountId: 'peer', id, name, microphoneMuted: false, deafened: false, speaking: false }], onChange: (listener: () => void) => { changed = listener; return () => { changed = () => {} } } }
  const controls = createVoiceVolumeControls({ participantCards: () => cards, remoteVoices: () => remote as never, screenViewer: () => null }, async () => ({ accountId: owner }), prefs)
  await controls.start(); controls.setParticipantVolume(id, 175)
  id = 'new-sid'; name = 'Renamed'; changed()
  expect(remote.setVolume).toHaveBeenLastCalledWith('new-sid', 175)
  controls.stop(); await controls.start()
  expect(controls.participants.value[0]?.volume).toBe(175)
  controls.stop(); owner = 'other'; await controls.start()
  expect(controls.participants.value[0]?.volume).toBe(100)
  controls.stop(); owner = 'owner'; await controls.start()
  expect(controls.participants.value[0]?.volume).toBe(175)
  await controls.reset()
  expect(remote.setVolume).toHaveBeenLastCalledWith('new-sid', 100)
  controls.dispose()
})
it('does not let a delayed reset cross logout', async () => {
  let resolve!: (value: { accountId: string }) => void
  const prefs = new VoiceVolumePreferences(null)
  const controls = createVoiceVolumeControls({ participantCards: () => null, remoteVoices: () => null, screenViewer: () => null }, () => new Promise(done => { resolve = done }), prefs)
  const resetting = controls.reset(); controls.stop(); resolve({ accountId: 'old-owner' }); await resetting
  prefs.bind('new-owner'); expect(prefs.participant('peer')).toBe(100)
  controls.dispose()
})
it('mutes, restores and resets the selected participant through the real gain callback', async () => {
  const saved = new Map<string, string>()
  const prefs = new VoiceVolumePreferences({ getItem: key => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value) } })
  const remote = { setVolume: vi.fn() }
  const cards = { cards: () => [{ accountId: 'peer', id: 'sid-a', name: 'Alice', microphoneMuted: false, deafened: false, speaking: false }], onChange: () => () => undefined }
  const controls = createVoiceVolumeControls({ participantCards: () => cards, remoteVoices: () => remote as never, screenViewer: () => null }, async () => ({ accountId: 'owner' }), prefs)
  await controls.start()
  controls.setParticipantVolume('sid-a', 135)
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 135)
  controls.setParticipantVolume('sid-a', 0)
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 0)
  controls.setParticipantVolume('sid-a', 0)
  controls.restoreParticipantVolume('sid-a')
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 135)
  expect(controls.participants.value[0]?.volume).toBe(135)
  controls.setParticipantVolume('sid-a', 0)
  controls.resetParticipantVolume('sid-a')
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 100)
  controls.restoreParticipantVolume('sid-a')
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 100)
  controls.dispose()
})
it('keeps the muted pair on the stable account across SID reconnect, reopen and restart', async () => {
  const saved = new Map<string, string>()
  const local = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value) } }
  const prefs = new VoiceVolumePreferences(local)
  let id = 'sid-old', changed: () => void = () => undefined
  const remote = { setVolume: vi.fn() }
  const cards = { cards: () => [{ accountId: 'peer', id, name: 'Alice', microphoneMuted: false, deafened: false, speaking: false }], onChange: (listener: () => void) => { changed = listener; return () => { changed = () => undefined } } }
  const controls = createVoiceVolumeControls({ participantCards: () => cards, remoteVoices: () => remote as never, screenViewer: () => null }, async () => ({ accountId: 'owner' }), prefs)
  await controls.start()
  controls.setParticipantVolume(id, 135)
  controls.setParticipantVolume(id, 0)
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-old', 0)
  id = 'sid-new'; changed()
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-new', 0)
  controls.restoreParticipantVolume('sid-new')
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-new', 135)
  controls.stop()
  await controls.start()
  expect(controls.participants.value[0]?.volume).toBe(135)
  controls.dispose()
  const restarted = new VoiceVolumePreferences(local)
  restarted.bind('owner')
  expect(restarted.participant('peer')).toBe(135)
})
it('refuses writes for departed cards, missing accounts and a reused SID of another account', async () => {
  const saved = new Map<string, string>()
  const prefs = new VoiceVolumePreferences({ getItem: key => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value) } })
  let roster: { accountId: string | null; id: string; name: string; microphoneMuted: boolean; deafened: boolean; speaking: boolean }[] = [
    { accountId: 'peer', id: 'sid-a', name: 'Alice', microphoneMuted: false, deafened: false, speaking: false },
    { accountId: null, id: 'sid-b', name: 'Bob', microphoneMuted: false, deafened: false, speaking: false },
  ]
  let changed: () => void = () => undefined
  const remote = { setVolume: vi.fn() }
  const cards = { cards: () => roster, onChange: (listener: () => void) => { changed = listener; return () => { changed = () => undefined } } }
  const controls = createVoiceVolumeControls({ participantCards: () => cards, remoteVoices: () => remote as never, screenViewer: () => null }, async () => ({ accountId: 'owner' }), prefs)
  await controls.start()
  controls.setParticipantVolume('sid-a', 175)
  expect(remote.setVolume).toHaveBeenCalledWith('sid-a', 175)
  controls.setParticipantVolume('sid-b', 80)
  expect(remote.setVolume).not.toHaveBeenCalledWith('sid-b', 80)
  roster = roster.filter(card => card.id !== 'sid-a')
  changed()
  controls.setParticipantVolume('sid-a', 50)
  expect(remote.setVolume).not.toHaveBeenCalledWith('sid-a', 50)
  expect(prefs.participant('peer')).toBe(175)
  roster = [{ accountId: 'peer-2', id: 'sid-a', name: 'Carol', microphoneMuted: false, deafened: false, speaking: false }]
  changed()
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 100)
  controls.setParticipantVolume('sid-a', 67)
  expect(prefs.participant('peer')).toBe(175)
  expect(prefs.participant('peer-2')).toBe(67)
  controls.dispose()
})
it('applies one target reset without touching another participant or the selected screen gain', async () => {
  const prefs = new VoiceVolumePreferences(null)
  const remote = { setVolume: vi.fn() }
  const screen = { onChange: () => () => undefined, selectedAccountId: 'peer', setAudioVolume: vi.fn() }
  const cards = { cards: () => [
    { accountId: 'peer', id: 'sid-a', name: 'Alice', microphoneMuted: false, deafened: false, speaking: false },
    { accountId: 'peer-2', id: 'sid-b', name: 'Bob', microphoneMuted: false, deafened: false, speaking: false },
  ], onChange: () => () => undefined }
  const controls = createVoiceVolumeControls({ participantCards: () => cards, remoteVoices: () => remote as never, screenViewer: () => screen as never }, async () => ({ accountId: 'owner' }), prefs)
  await controls.start()
  controls.setParticipantVolume('sid-a', 135)
  controls.setParticipantVolume('sid-b', 67)
  controls.setScreenVolume(40)
  expect(screen.setAudioVolume).toHaveBeenLastCalledWith(40)
  controls.resetParticipantVolume('sid-a')
  expect(remote.setVolume).toHaveBeenCalledWith('sid-a', 100)
  expect(controls.participants.value.find(candidate => candidate.id === 'sid-b')?.volume).toBe(67)
  expect(screen.setAudioVolume).toHaveBeenLastCalledWith(40)
  controls.dispose()
})
it('keeps the applied gain and shows the honest fallback warning when storage denies', async () => {
  const remote = { setVolume: vi.fn() }
  const cards = { cards: () => [{ accountId: 'peer', id: 'sid-a', name: 'Alice', microphoneMuted: false, deafened: false, speaking: false }], onChange: () => () => undefined }
  const controls = createVoiceVolumeControls({ participantCards: () => cards, remoteVoices: () => remote as never, screenViewer: () => null }, async () => ({ accountId: 'owner' }), new VoiceVolumePreferences(null))
  await controls.start()
  controls.setParticipantVolume('sid-a', 135)
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 135)
  controls.setParticipantVolume('sid-a', 0)
  controls.restoreParticipantVolume('sid-a')
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-a', 135)
  expect(controls.error.value).toBe('Настройки громкости недоступны; изменения действуют до выхода.')
  controls.dispose()
})
it('refuses stale owner-scoped targets after SID reuse, departure and owner round trip, and admits the fresh rendered target', async () => {
  const saved = new Map<string, string>()
  const prefs = new VoiceVolumePreferences({ getItem: key => saved.get(key) ?? null, setItem: (key, value) => { saved.set(key, value) } })
  let owner = 'owner'
  let roster: { accountId: string | null; id: string; name: string; microphoneMuted: boolean; deafened: boolean; speaking: boolean }[] = [
    { accountId: 'peer', id: 'sid-a', name: 'Alice', microphoneMuted: false, deafened: false, speaking: false },
    { accountId: 'peer-3', id: 'sid-b', name: 'Bob', microphoneMuted: false, deafened: false, speaking: false },
  ]
  let changed: () => void = () => undefined
  const remote = { setVolume: vi.fn() }
  const cards = { cards: () => roster, onChange: (listener: () => void) => { changed = listener; return () => { changed = () => undefined } } }
  const controls = createVoiceVolumeControls({ participantCards: () => cards, remoteVoices: () => remote as never, screenViewer: () => null }, async () => ({ accountId: owner }), prefs)
  await controls.start()
  const alice = controls.participantTarget(controls.participants.value[0])!
  const bob = controls.participantTarget(controls.participants.value[1])!
  roster = [{ accountId: 'peer-2', id: 'sid-a', name: 'Carol', microphoneMuted: false, deafened: false, speaking: false }, roster[1]]
  changed()
  expect(remote.setVolume).toHaveBeenCalledTimes(4)
  controls.setParticipantVolume(alice, 67)
  controls.restoreParticipantVolume(alice)
  controls.resetParticipantVolume(alice)
  expect(remote.setVolume).toHaveBeenCalledTimes(4)
  expect(remote.setVolume).not.toHaveBeenCalledWith('sid-a', 67)
  expect(prefs.participant('peer-2')).toBe(100)
  expect(prefs.participant('peer')).toBe(100)
  const carol = controls.participantTarget(controls.participants.value[0])!
  controls.setParticipantVolume(carol, 67)
  expect(remote.setVolume).toHaveBeenCalledWith('sid-a', 67)
  expect(prefs.participant('peer-2')).toBe(67)
  controls.setParticipantVolume(carol, 0)
  controls.restoreParticipantVolume(alice)
  controls.resetParticipantVolume(alice)
  expect(prefs.participant('peer-2')).toBe(0)
  expect(remote.setVolume).toHaveBeenCalledTimes(8)
  roster = [roster[1]]
  changed()
  expect(remote.setVolume).toHaveBeenCalledTimes(9)
  controls.setParticipantVolume(carol, 80)
  expect(remote.setVolume).toHaveBeenCalledTimes(9)
  expect(remote.setVolume).not.toHaveBeenCalledWith('sid-a', 80)
  controls.setParticipantVolume(bob, 55)
  expect(remote.setVolume).toHaveBeenCalledWith('sid-b', 55)
  expect(prefs.participant('peer-3')).toBe(55)
  controls.stop(); owner = 'other'; await controls.start()
  controls.stop(); owner = 'owner'; await controls.start()
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-b', 55)
  expect(prefs.participant('peer-3')).toBe(55)
  controls.setParticipantVolume(bob, 80)
  expect(prefs.participant('peer-3')).toBe(55)
  expect(remote.setVolume).not.toHaveBeenCalledWith('sid-b', 80)
  const bobAgain = controls.participantTarget(controls.participants.value[0])!
  expect(bobAgain.accountId).toBe('peer-3')
  controls.setParticipantVolume(bobAgain, 90)
  expect(remote.setVolume).toHaveBeenLastCalledWith('sid-b', 90)
  expect(prefs.participant('peer-3')).toBe(90)
  roster = [...roster, { accountId: null, id: 'sid-c', name: 'Dave', microphoneMuted: false, deafened: false, speaking: false }]
  changed()
  expect(controls.participantTarget(controls.participants.value[1])).toBeNull()
  controls.dispose()
})
