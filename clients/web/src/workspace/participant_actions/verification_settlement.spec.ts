import { describe, expect, it } from 'vitest'

import { refusalFor } from './resolve'
import { revalidateParticipantAction } from './invoke'
import type { ParticipantActionAuthority, ParticipantActionCommand } from './types'

// Issue #963 U09 B, Web profile follow-up — the cold-directory handshake on the shared menu: the
// menu may open while the existing directory owner's identity lookup for the pinned target account
// is still in flight, so the opening snapshot honestly carries the target as verification-pending.
// The owner's settle (null → verified for the very same account) is the verified owner completing,
// not identity drift; every other movement — a wrong target, a swapped or dropped verified user, a
// stale actor, an unflagged unverified opening — stays refused exactly as before. The drift loops
// carry one real screen source on both sides, exactly like the invocation gate's own baseline, so
// watch-screen reaches the drift checks instead of its opening source gate.
const TOKEN = { id: 'qa-session-1', accountId: 'qa-target', scope: 1, source: 2 }
const SCREEN = [{ id: 'qa-stream-1', accountId: 'qa-target' }]
const COMMANDS: readonly ParticipantActionCommand[] = ['open-profile', 'open-dm', 'watch-screen', 'set-volume', 'restore-volume', 'reset-volume', 'kick-voice']

function authority(overrides: Partial<ParticipantActionAuthority> = {}): ParticipantActionAuthority {
  return {
    actor: { accountId: 'qa-self', role: 'ADMINISTRATOR' },
    target: { self: false, accountID: 'qa-target', userID: 'qa-user-1', sessionID: 'qa-session-1' },
    room: { activeChannelID: 'qa-voice-1', targetChannelID: 'qa-voice-1', targetInActiveRoom: true },
    voice: { captured: { ...TOKEN }, current: { ...TOKEN } },
    screens: SCREEN,
    kickPending: false,
    ...overrides,
  }
}

/** The opening snapshot of a cold open: the account pinned, the directory owner's lookup for it
 * recorded as in flight and the verified user id honestly absent. */
function coldOpening(): ParticipantActionAuthority {
  return authority({ target: { self: false, accountID: 'qa-target', userID: null, sessionID: 'qa-session-1', verificationPending: true } })
}

function between(command: ParticipantActionCommand, captured: ParticipantActionAuthority, current: ParticipantActionAuthority) {
  return revalidateParticipantAction({ command, captured, current })
}

describe('cold-directory verification settlement', () => {
  it('admits every command once the directory owner settles the recorded pending verification', () => {
    for (const command of COMMANDS) expect(between(command, coldOpening(), authority())).toEqual({ ok: true })
  })

  it('keeps the DM command waiting while the recorded lookup is still in flight', () => {
    expect(refusalFor('open-dm', coldOpening())).toBe('verification-pending')
    expect(refusalFor('open-profile', coldOpening())).toBeNull()
    expect(between('open-dm', coldOpening(), coldOpening())).toEqual({ ok: false, refusal: 'verification-pending' })
    expect(between('open-profile', coldOpening(), coldOpening())).toEqual({ ok: true })
  })

  it('refuses a wrong target after the recorded pending opening', () => {
    const neighbor = authority({ target: { self: false, accountID: 'qa-neighbor', userID: 'qa-user-1', sessionID: 'qa-session-1' } })
    for (const command of COMMANDS) expect(between(command, coldOpening(), neighbor)).toEqual({ ok: false, refusal: 'target-changed' })
  })

  it('refuses a stale actor after the recorded pending opening', () => {
    const switched = authority({ actor: { accountId: 'qa-other', role: 'ADMINISTRATOR' } })
    for (const command of COMMANDS) expect(between(command, coldOpening(), switched)).toEqual({ ok: false, refusal: 'account-changed' })
  })

  it('refuses identity drift onto another verified user or back to unverified, as before', () => {
    const swapped = authority({ target: { self: false, accountID: 'qa-target', userID: 'qa-user-2', sessionID: 'qa-session-1' } })
    for (const command of COMMANDS) expect(between(command, authority(), swapped)).toEqual({ ok: false, refusal: 'target-changed' })
    const unverified = authority({ target: { self: false, accountID: 'qa-target', userID: null, sessionID: 'qa-session-1' } })
    for (const command of COMMANDS) expect(between(command, authority(), unverified)).toEqual({ ok: false, refusal: 'target-changed' })
  })

  it('never defers or settles without the recorded handshake', () => {
    const unflagged = authority({ target: { self: false, accountID: 'qa-target', userID: null, sessionID: 'qa-session-1' } })
    expect(between('open-dm', unflagged, authority())).toEqual({ ok: false, refusal: 'unverified-target' })
    expect(between('open-profile', unflagged, authority())).toEqual({ ok: false, refusal: 'target-changed' })
  })
})