import { describe, expect, it } from 'vitest'

import { refusalFor } from './resolve'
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

describe('fail-closed actor and target identity', () => {
  it.each(COMMANDS)('requires a confirmed actor for %s', (command) => {
    expect(refusalFor(command, authority({ actor: { accountId: null, role: 'ADMINISTRATOR' } }))).toBe('actor-unverified')
    expect(refusalFor(command, authority({ actor: { accountId: '   ', role: 'MEMBER' } }))).toBe('actor-unverified')
  })

  it.each(COMMANDS)('rejects a false-matched target on %s', (command) => {
    const falseMatch = authority({ target: { self: false, accountID: 'qa-self', userID: 'qa-self', sessionID: 'qa-session-1' } })
    expect(refusalFor(command, falseMatch)).toBe('target-contradiction')
  })

  it('rejects a self flag on a different account and never equates cross-namespace IDs', () => {
    expect(refusalFor('kick-voice', authority({ target: { self: true, accountID: 'qa-other', userID: 'qa-user-1', sessionID: null } }))).toBe('target-contradiction')
    const crossNamespace = authority({ target: { self: false, accountID: 'qa-target', userID: 'qa-self', sessionID: 'qa-session-1' } })
    expect(refusalFor('open-dm', crossNamespace)).toBe(null)
  })

  it('rejects blank identities defensively', () => {
    expect(refusalFor('open-dm', authority({ target: { self: false, accountID: 'qa-target', userID: '   ', sessionID: 'qa-session-1' } }))).toBe('unverified-target')
    expect(refusalFor('open-profile', authority({ target: { self: false, accountID: '  ', userID: null, sessionID: null } }))).toBe('unverified-target')
    expect(refusalFor('kick-voice', authority({ target: { self: false, accountID: 'qa-target', userID: 'qa-user-1', sessionID: '  ' } }))).toBe('unverified-target')
    expect(refusalFor('set-volume', authority({ room: { activeChannelID: 'qa-voice-1', targetChannelID: '  ', targetInActiveRoom: true } }))).toBe('room-contradiction')
  })
})

describe('fail-closed active room contradictions', () => {
  it('rejects a target channel that contradicts the active room', () => {
    const shifted = authority({ room: { activeChannelID: 'qa-voice-1', targetChannelID: 'qa-voice-2', targetInActiveRoom: true } })
    expect(refusalFor('kick-voice', shifted)).toBe('room-contradiction')
    expect(refusalFor('set-volume', shifted)).toBe('room-contradiction')
    expect(refusalFor('open-dm', shifted)).toBe(null)
    const noActive = authority({ room: { activeChannelID: null, targetChannelID: 'qa-voice-1', targetInActiveRoom: true } })
    expect(refusalFor('kick-voice', noActive)).toBe('room-contradiction')
    expect(refusalFor('open-profile', noActive)).toBe(null)
  })

  it('keeps profile and DM usable when the target is merely in another channel', () => {
    const elsewhere = authority({ room: { activeChannelID: 'qa-voice-1', targetChannelID: 'qa-voice-2', targetInActiveRoom: false } })
    expect(refusalFor('open-profile', elsewhere)).toBe(null)
    expect(refusalFor('open-dm', elsewhere)).toBe(null)
    expect(refusalFor('kick-voice', elsewhere)).toBe('target-not-in-active-room')
    expect(refusalFor('set-volume', elsewhere)).toBe('target-not-in-active-room')
  })
})

describe('fail-closed screen sources', () => {
  it('rejects blank, local and unverified sources on the real accountId field', () => {
    expect(refusalFor('watch-screen', authority({ screens: [{ id: 'qa-stream-1', accountId: 'qa-target' }] }))).toBe(null)
    expect(refusalFor('watch-screen', authority({ screens: [{ id: '   ', accountId: 'qa-target' }] }))).toBe('no-watchable-source')
    expect(refusalFor('watch-screen', authority({ screens: [{ id: 'qa-stream-1', accountId: 'qa-target', isLocal: true }] }))).toBe('no-watchable-source')
    expect(refusalFor('watch-screen', authority({ screens: [{ id: 'qa-stream-1', accountId: '  ' }] }))).toBe('no-watchable-source')
    expect(refusalFor('watch-screen', authority({ screens: [{ id: 'qa-stream-1', accountId: 'qa-neighbor' }] }))).toBe('no-watchable-source')
  })
})