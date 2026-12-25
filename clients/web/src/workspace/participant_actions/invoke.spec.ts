import { describe, expect, it } from 'vitest'

import { revalidateParticipantAction } from './invoke'
import type { ParticipantActionAuthority, ParticipantActionCommand, ParticipantActionRefusal } from './types'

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

const BASE = authority()
const SCREEN = [{ id: 'qa-stream-1', accountId: 'qa-target' }]

function between(command: ParticipantActionCommand, captured: ParticipantActionAuthority, current: ParticipantActionAuthority) {
  return revalidateParticipantAction({ command, captured, current })
}

describe('participant action invocation gate', () => {
  it('accepts an invocation whose captured scope still matches the current authority', () => {
    expect(between('kick-voice', BASE, authority())).toEqual({ ok: true })
    expect(between('set-volume', BASE, authority())).toEqual({ ok: true })
    expect(between('watch-screen', authority({ screens: SCREEN }), authority({ screens: SCREEN }))).toEqual({ ok: true })
  })

  it.each([
    ['account switch', 'account-changed', { actor: { accountId: 'qa-other', role: 'ADMINISTRATOR' } }],
    ['target row shifted to a neighbor', 'target-changed', { target: { self: false, accountID: 'qa-neighbor', userID: 'qa-user-1', sessionID: 'qa-session-1' } }],
    ['target self flip', 'target-changed', { target: { self: true, accountID: 'qa-target', userID: 'qa-user-1', sessionID: 'qa-session-1' } }],
  ] as Array<[string, ParticipantActionRefusal, Partial<ParticipantActionAuthority>]>)('refuses every command after a %s', (_label, refusal, current) => {
    const opened = authority({ screens: SCREEN })
    for (const command of COMMANDS) expect(between(command, opened, authority(current))).toEqual({ ok: false, refusal })
  })

  it('refuses session-bound commands after a SID change and keeps unrelated commands usable', () => {
    const moved = authority({
      target: { self: false, accountID: 'qa-target', userID: 'qa-user-1', sessionID: 'qa-session-2' },
      voice: { captured: { ...TOKEN, id: 'qa-session-2' }, current: { ...TOKEN, id: 'qa-session-2' } },
    })
    expect(between('set-volume', BASE, moved)).toEqual({ ok: false, refusal: 'session-changed' })
    expect(between('restore-volume', BASE, moved)).toEqual({ ok: false, refusal: 'session-changed' })
    expect(between('kick-voice', BASE, moved)).toEqual({ ok: false, refusal: 'session-changed' })
    expect(between('open-dm', BASE, moved)).toEqual({ ok: true })
    expect(between('open-profile', BASE, moved)).toEqual({ ok: true })
  })

  it('refuses kick after role revocation and keeps unrelated commands usable', () => {
    const revoked = authority({ actor: { accountId: 'qa-self', role: 'MEMBER' } })
    expect(between('kick-voice', BASE, revoked)).toEqual({ ok: false, refusal: 'role-changed' })
    expect(between('open-dm', BASE, revoked)).toEqual({ ok: true })
    expect(between('set-volume', BASE, revoked)).toEqual({ ok: true })
    expect(between('open-profile', BASE, revoked)).toEqual({ ok: true })
  })

  it('refuses room-bound commands after the actor moved to another voice room', () => {
    const moved = authority({ room: { activeChannelID: 'qa-voice-2', targetChannelID: 'qa-voice-2', targetInActiveRoom: true } })
    expect(between('kick-voice', BASE, moved)).toEqual({ ok: false, refusal: 'room-changed' })
    expect(between('set-volume', BASE, moved)).toEqual({ ok: false, refusal: 'room-changed' })
    expect(between('open-dm', BASE, moved)).toEqual({ ok: true })
  })

  it('refuses room-bound commands after the target left the room', () => {
    const left = authority({ room: { activeChannelID: 'qa-voice-1', targetChannelID: null, targetInActiveRoom: false }, voice: { captured: null, current: null } })
    expect(between('set-volume', BASE, left)).toEqual({ ok: false, refusal: 'target-not-in-active-room' })
    expect(between('kick-voice', BASE, left)).toEqual({ ok: false, refusal: 'target-not-in-active-room' })
    expect(between('open-profile', BASE, left)).toEqual({ ok: true })
    expect(between('open-dm', BASE, left)).toEqual({ ok: true })
  })

  it('refuses screen watching after the source is lost or replaced, keeping others usable', () => {
    const withScreen = authority({ screens: SCREEN })
    expect(between('watch-screen', withScreen, withScreen)).toEqual({ ok: true })
    expect(between('watch-screen', withScreen, authority({ screens: [] }))).toEqual({ ok: false, refusal: 'source-changed' })
    expect(between('watch-screen', withScreen, authority({ screens: [{ id: 'qa-stream-2', accountId: 'qa-target' }] }))).toEqual({ ok: false, refusal: 'source-changed' })
    expect(between('open-dm', withScreen, authority({ screens: [] }))).toEqual({ ok: true })
  })

  it('refuses the voice group once the captured token went stale after the menu opened', () => {
    const restamped = authority({ voice: { captured: { ...TOKEN }, current: { ...TOKEN, source: 9 } } })
    expect(between('set-volume', BASE, restamped)).toEqual({ ok: false, refusal: 'voice-token-stale' })
    expect(between('reset-volume', BASE, restamped)).toEqual({ ok: false, refusal: 'voice-token-stale' })
    expect(between('kick-voice', BASE, restamped)).toEqual({ ok: true })
  })

  it('refuses a duplicate kick while an attempt is pending and keeps other commands usable', () => {
    const pending = authority({ kickPending: true })
    expect(between('kick-voice', BASE, pending)).toEqual({ ok: false, refusal: 'attempt-pending' })
    expect(between('open-dm', BASE, pending)).toEqual({ ok: true })
    expect(between('set-volume', BASE, pending)).toEqual({ ok: true })
  })

  it('rejects a stale token even when the caller replaced both captured and current tokens', () => {
    const replaced = authority({ voice: { captured: { ...TOKEN, source: 9 }, current: { ...TOKEN, source: 9 } } })
    expect(between('set-volume', BASE, replaced)).toEqual({ ok: false, refusal: 'voice-token-stale' })
    expect(between('kick-voice', BASE, replaced)).toEqual({ ok: true })
  })

  it('rejects a command whose opening authority was already ineligible', () => {
    expect(between('set-volume', authority({ voice: { captured: null, current: null } }), BASE)).toEqual({ ok: false, refusal: 'voice-token-unavailable' })
    expect(between('set-volume', authority({ room: { activeChannelID: 'qa-voice-1', targetChannelID: null, targetInActiveRoom: false } }), BASE)).toEqual({ ok: false, refusal: 'target-not-in-active-room' })
  })

  it('rejects an ambiguous source set change instead of joining screen IDs into one string', () => {
    const combined = authority({ screens: [{ id: 'qa-stream-1,qa-stream-2', accountId: 'qa-target' }] })
    const split = authority({ screens: [{ id: 'qa-stream-1', accountId: 'qa-target' }, { id: 'qa-stream-2', accountId: 'qa-target' }] })
    expect(between('watch-screen', combined, split)).toEqual({ ok: false, refusal: 'source-changed' })
    expect(between('open-dm', combined, split)).toEqual({ ok: true })
  })
})