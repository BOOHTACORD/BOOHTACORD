import { describe, expect, it } from 'vitest'

import { refusalFor, resolveParticipantActions } from './resolve'
import type { ParticipantActionAuthority, ParticipantActionCommand } from './types'

const TOKEN = { id: 'qa-session-1', accountId: 'qa-target', scope: 1, source: 2 }
const COMMANDS: readonly ParticipantActionCommand[] = ['open-profile', 'open-dm', 'watch-screen', 'set-volume', 'restore-volume', 'reset-volume', 'kick-voice']

function authority(overrides: Partial<ParticipantActionAuthority> = {}): ParticipantActionAuthority {
  return {
    actor: { accountId: 'qa-self', role: 'ADMINISTRATOR' },
    target: { self: false, accountID: 'qa-target', userID: 'qa-user-1', sessionID: 'qa-session-1' },
    room: { activeChannelID: 'qa-voice-1', targetChannelID: 'qa-voice-1', targetInActiveRoom: true },
    voice: { captured: { ...TOKEN }, current: { ...TOKEN } },
    screens: [],
    kickPending: false,
    ...overrides,
  }
}

describe('participant action resolver identity cases', () => {
  it.each(COMMANDS)('refuses %s on self', (command) => {
    const self = authority({ target: { self: true, accountID: 'qa-self', userID: 'qa-user-1', sessionID: null } })
    expect(refusalFor(command, self)).toBe('self-target')
  })

  it.each(COMMANDS)('refuses %s on an absent unverified target', (command) => {
    const absent = authority({ target: { self: false, accountID: null, userID: null, sessionID: null } })
    expect(refusalFor(command, absent)).toBe('unverified-target')
  })

  it('gates DM on a verified user id while the profile stays usable', () => {
    const voiceOnly = authority({ target: { self: false, accountID: 'qa-target', userID: null, sessionID: 'qa-session-1' } })
    expect(refusalFor('open-dm', voiceOnly)).toBe('unverified-target')
    expect(refusalFor('open-profile', voiceOnly)).toBe(null)
  })

  it.each([
    ['ADMINISTRATOR' as const, null],
    ['MEMBER' as const, 'viewer-not-administrator'],
  ])('resolves kick for a %s viewer in the same active room', (role, refusal) => {
    expect(refusalFor('kick-voice', authority({ actor: { accountId: 'qa-self', role } }))).toBe(refusal)
  })
})

describe('participant action resolver voice and screen cases', () => {
  const LEFT: Partial<ParticipantActionAuthority> = { room: { activeChannelID: null, targetChannelID: null, targetInActiveRoom: false }, voice: { captured: null, current: null } }

  it.each(['set-volume', 'restore-volume', 'reset-volume', 'kick-voice'] as const)('refuses %s for a target outside the active voice room', (command) => {
    expect(refusalFor(command, authority(LEFT))).toBe('target-not-in-active-room')
  })

  it('keeps profile and DM usable after the target left the room', () => {
    const left = authority(LEFT)
    expect(refusalFor('open-profile', left)).toBe(null)
    expect(refusalFor('open-dm', left)).toBe(null)
  })

  it('filters screen viewing by current owner and watchability', () => {
    expect(refusalFor('watch-screen', authority({ screens: [{ id: 'qa-stream-1', accountId: 'qa-target' }] }))).toBe(null)
    expect(refusalFor('watch-screen', authority({ screens: [{ id: 'qa-stream-1', accountId: 'qa-neighbor' }] }))).toBe('no-watchable-source')
    expect(refusalFor('watch-screen', authority({ screens: [{ id: 'qa-stream-1', accountId: 'qa-target', isLocal: true }] }))).toBe('no-watchable-source')
    expect(refusalFor('watch-screen', authority({ screens: [{ id: 'qa-stream-1', accountId: null }] }))).toBe('no-watchable-source')
    expect(refusalFor('watch-screen', authority({ screens: [] }))).toBe('no-watchable-source')
  })

  it('refuses the voice group without a scoped, fresh token for the same target', () => {
    expect(refusalFor('set-volume', authority({ voice: { captured: null, current: null } }))).toBe('voice-token-unavailable')
    expect(refusalFor('set-volume', authority({ voice: { captured: 'qa-session-1', current: 'qa-session-1' } }))).toBe('voice-token-unavailable')
    expect(refusalFor('set-volume', authority({ voice: { captured: { ...TOKEN, scope: 2 }, current: { ...TOKEN } } }))).toBe('voice-token-stale')
    expect(refusalFor('set-volume', authority({ voice: { captured: { ...TOKEN, source: 3 }, current: { ...TOKEN } } }))).toBe('voice-token-stale')
    expect(refusalFor('reset-volume', authority({ voice: { captured: { ...TOKEN }, current: { ...TOKEN, accountId: 'qa-neighbor' } } }))).toBe('voice-token-stale')
    expect(refusalFor('set-volume', authority({ voice: { captured: { ...TOKEN, id: 'qa-session-2' }, current: { ...TOKEN, id: 'qa-session-2' } } }))).toBe('voice-token-stale')
    expect(refusalFor('set-volume', authority({ voice: { captured: { ...TOKEN, source: 9 }, current: { ...TOKEN, source: 9 } } }))).toBe(null)
  })

  it('blocks kick while an attempt is pending and keeps other commands usable', () => {
    const pending = authority({ kickPending: true })
    expect(refusalFor('kick-voice', pending)).toBe('attempt-pending')
    expect(refusalFor('open-dm', pending)).toBe(null)
    expect(refusalFor('set-volume', pending)).toBe(null)
  })
})

describe('participant action menu model', () => {
  it('resolves the grouped commands in the shared menu order', () => {
    const model = resolveParticipantActions(authority({ screens: [{ id: 'qa-stream-1', accountId: 'qa-target' }] }))
    expect(model.identity.map((action) => action.command)).toEqual(['open-profile', 'open-dm', 'watch-screen'])
    expect(model.volume.map((action) => action.command)).toEqual(['set-volume', 'restore-volume', 'reset-volume'])
    expect(model.moderation.map((action) => action.command)).toEqual(['kick-voice'])
    for (const action of [...model.identity, ...model.volume, ...model.moderation]) expect(action.refusal).toBe(null)
    expect(model.identity[0]?.group).toBe('identity')
    expect(model.volume[0]?.group).toBe('volume')
    expect(model.moderation[0]?.group).toBe('moderation')
  })

  it('marks every refused command with its reason instead of dropping it', () => {
    const model = resolveParticipantActions(authority({ actor: { accountId: 'qa-self', role: 'MEMBER' } }))
    expect(model.moderation[0]?.refusal).toBe('viewer-not-administrator')
    expect(model.volume.every((action) => action.refusal === null)).toBe(true)
    expect(model.identity[2]?.refusal).toBe('no-watchable-source')
  })
})