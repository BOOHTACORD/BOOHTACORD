import { describe, expect, it } from 'vitest'

import { refusalFor } from '../participant_actions/resolve'
import type { ParticipantActionAuthority } from '../participant_actions/types'
import { rosterAuthority, type RosterAuthorityInput } from './authority'

// Issue #963 U09 B, Web packet 7 — the profile entry's directory target: the open profile popover
// offers the shared menu for a person outside the active voice roster, so the authority keeps the
// directory-verified identity while every roster-bound fact (session, room link, voice stamp,
// screen sources) stays honestly absent. No phantom voice actions, no second identity source.
function input(overrides: Partial<RosterAuthorityInput> = {}): RosterAuthorityInput {
  return { actorAccountId: 'qa-self', actorRole: 'ADMINISTRATOR', row: null, activeChannelID: 'qa-voice-1', verifiedUserID: 'qa-directory', kickPending: false, screenSources: () => [], watchOwnerReady: () => true, targetAccountID: 'qa-directory', ...overrides }
}
function authority(overrides: Partial<RosterAuthorityInput> = {}): ParticipantActionAuthority { return rosterAuthority(input(overrides)) }

const VOICE_COMMANDS = ['watch-screen', 'set-volume', 'restore-volume', 'reset-volume', 'kick-voice'] as const
const ALL_COMMANDS = ['open-profile', 'open-dm', ...VOICE_COMMANDS] as const

describe('directory target authority (packet 7 profile entry)', () => {
  it('keeps the directory-verified identity while the roster link stays absent', () => {
    const built = authority()
    expect(built.target).toEqual({ self: false, accountID: 'qa-directory', userID: 'qa-directory', sessionID: null })
    expect(built.room).toEqual({ activeChannelID: 'qa-voice-1', targetChannelID: null, targetInActiveRoom: false })
    expect(built.voice.captured).toBeNull()
    expect(built.voice.current).toBeNull()
    expect(built.screens).toEqual([])
  })

  it('allows the social commands and refuses every roster-bound command', () => {
    const built = authority()
    expect(refusalFor('open-profile', built)).toBeNull()
    expect(refusalFor('open-dm', built)).toBeNull()
    for (const command of VOICE_COMMANDS) expect(refusalFor(command, built)).not.toBeNull()
  })

  it('marks the actor own directory row as self and refuses everything', () => {
    const built = authority({ targetAccountID: 'qa-self' })
    expect(built.target.self).toBe(true)
    for (const command of ALL_COMMANDS) expect(refusalFor(command, built)).toBe('self-target')
  })

  it('keeps an unverified directory target unverified for the DM command', () => {
    const built = authority({ verifiedUserID: null })
    expect(refusalFor('open-dm', built)).toBe('unverified-target')
    expect(refusalFor('open-profile', built)).toBeNull()
  })

  // Issue #963 U09 B profile follow-up — the cold-directory handshake: while the existing
  // directory owner's lookup for the pinned account is still in flight, the authority records the
  // pending state so the invocation gate can admit the owner's settle instead of the menu freezing
  // the target unverified for the whole session. The DM command stays waiting, never bypassed.
  it('records an in-flight directory lookup while the verified user id stays absent', () => {
    const built = authority({ verifiedUserID: null, verificationPending: true })
    expect(built.target.verificationPending).toBe(true)
    expect(refusalFor('open-dm', built)).toBe('verification-pending')
    expect(refusalFor('open-profile', built)).toBeNull()
    for (const command of VOICE_COMMANDS) expect(refusalFor(command, built)).not.toBeNull()
  })

  it('preserves the unverified shape while nothing is selected', () => {
    const built = rosterAuthority(input({ targetAccountID: null }))
    expect(built.target).toEqual({ self: false, accountID: null, userID: null, sessionID: null })
    for (const command of ALL_COMMANDS) expect(refusalFor(command, built)).toBe('unverified-target')
  })
})