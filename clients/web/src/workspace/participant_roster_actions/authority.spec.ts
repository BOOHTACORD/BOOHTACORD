import { describe, expect, it } from 'vitest'

import { refusalFor } from '../participant_actions/resolve'
import type { ParticipantActionAuthority } from '../participant_actions/types'
import type { ScreenViewerCard } from '../../voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../voice/voice_volume_controls'
import { rosterAuthority, type RosterAuthorityInput } from './authority'

const token = { id: 'qa-session-1', accountId: 'qa-member', scope: 1, source: 2 }

function row(overrides: Partial<VoiceVolumeParticipant> = {}): VoiceVolumeParticipant {
  return { accountId: 'qa-member', deafened: false, id: 'qa-session-1', microphoneMuted: false, name: 'member', speaking: false, volume: 100, token: { ...token }, ...overrides }
}

/** The viewer owner's card shape for the row's own session: account and participant SID match. */
function screenCard(overrides: Partial<ScreenViewerCard> = {}): ScreenViewerCard {
  return { accountId: 'qa-member', hasAudio: true, id: 'qa-screen', participantId: 'qa-session-1', participantName: 'member', ...overrides }
}

function input(overrides: Partial<RosterAuthorityInput> = {}): RosterAuthorityInput {
  return { actorAccountId: 'qa-self', actorRole: 'ADMINISTRATOR', row: row(), activeChannelID: 'qa-voice-1', verifiedUserID: 'qa-member', kickPending: false, screenSources: () => [], watchOwnerReady: () => true, ...overrides }
}

function authority(overrides: Partial<RosterAuthorityInput> = {}): ParticipantActionAuthority { return rosterAuthority(input(overrides)) }

const COMMANDS = ['open-profile', 'open-dm', 'watch-screen', 'set-volume', 'restore-volume', 'reset-volume', 'kick-voice'] as const

describe('roster authority mapping', () => {
  it('maps the live roster row onto the target, the active room and the scoped voice stamp', () => {
    const built = authority()
    expect(built.actor).toEqual({ accountId: 'qa-self', role: 'ADMINISTRATOR' })
    expect(built.target).toEqual({ self: false, accountID: 'qa-member', userID: 'qa-member', sessionID: 'qa-session-1' })
    expect(built.room).toEqual({ activeChannelID: 'qa-voice-1', targetChannelID: 'qa-voice-1', targetInActiveRoom: true })
    expect(built.voice.captured).toEqual(token)
    expect(built.voice.current).toEqual(token)
    expect(built.kickPending).toBe(false)
  })

  it('carries the pending kick attempt into the authority so the menu hides and notes it', () => {
    expect(refusalFor('kick-voice', authority({ kickPending: true }))).toBe('attempt-pending')
    expect(refusalFor('open-profile', authority({ kickPending: true }))).toBeNull()
  })

  it('projects only the row\'s own live remote source and keeps watch honest without one', () => {
    expect(authority().screens).toEqual([])
    expect(refusalFor('watch-screen', authority())).toBe('no-watchable-source')
    const built = authority({ screenSources: () => [screenCard()] })
    expect(built.screens).toEqual([{ id: 'qa-screen', accountId: 'qa-member' }])
    expect(refusalFor('watch-screen', built)).toBeNull()
  })

  it('never projects a local, foreign-account or replaced-session source onto the roster row', () => {
    const variants = [screenCard({ isLocal: true }), screenCard({ accountId: 'qa-other' }), screenCard({ participantId: 'qa-session-old' })]
    for (const card of variants) {
      const built = authority({ screenSources: () => [card] })
      expect(built.screens).toEqual([])
      expect(refusalFor('watch-screen', built)).toBe('no-watchable-source')
    }
  })

  it('projects no watch source while the actor has no active channel', () => {
    const built = authority({ activeChannelID: null, screenSources: () => [screenCard()] })
    expect(built.screens).toEqual([])
    expect(refusalFor('watch-screen', built)).toBe('no-watchable-source')
  })

  it('projects no watch source while the existing screen owner cannot accept a dispatch', () => {
    // Issue #963 U09 B cross-view follow-up: a DM or an open panel view unmounts the real viewer
    // owner; live cards alone must never offer watch-screen against a missing owner. The edge is
    // read live at build time, so the projection returns the moment the owner remounts.
    const unready = authority({ watchOwnerReady: () => false, screenSources: () => [screenCard()] })
    expect(unready.screens).toEqual([])
    expect(refusalFor('watch-screen', unready)).toBe('no-watchable-source')
    let ready = false
    expect(rosterAuthority(input({ watchOwnerReady: () => ready, screenSources: () => [screenCard()] })).screens).toEqual([])
    ready = true
    expect(rosterAuthority(input({ watchOwnerReady: () => ready, screenSources: () => [screenCard()] })).screens).toEqual([{ id: 'qa-screen', accountId: 'qa-member' }])
  })

  it('marks the actor own row as self and refuses every command', () => {
    const built = rosterAuthority(input({ row: row({ accountId: 'qa-self', token: { ...token, accountId: 'qa-self' } }) }))
    expect(built.target.self).toBe(true)
    for (const command of COMMANDS) expect(refusalFor(command, built)).toBe('self-target')
  })

  it('treats a departed row as unverified and out of the active room for every command', () => {
    const built = authority({ row: null, verifiedUserID: null })
    expect(built.target).toEqual({ self: false, accountID: null, userID: null, sessionID: null })
    expect(built.room).toEqual({ activeChannelID: 'qa-voice-1', targetChannelID: null, targetInActiveRoom: false })
    expect(built.voice.captured).toBeNull()
    expect(built.voice.current).toBeNull()
    for (const command of COMMANDS) expect(refusalFor(command, built)).toBe('unverified-target')
  })

  it('hides the DM command until the profile identity is verified and allows it after', () => {
    expect(refusalFor('open-dm', authority({ verifiedUserID: null }))).toBe('unverified-target')
    expect(refusalFor('open-dm', authority())).toBeNull()
  })

  it('refuses the voice-bound commands without the scoped row token but keeps the identity commands', () => {
    const built = authority({ row: row({ token: null }) })
    for (const command of ['set-volume', 'restore-volume', 'reset-volume'] as const) expect(refusalFor(command, built)).toBe('voice-token-unavailable')
    expect(refusalFor('open-profile', built)).toBeNull()
    expect(refusalFor('open-dm', built)).toBeNull()
    expect(refusalFor('kick-voice', built)).toBeNull()
  })

  it('refuses the voice-bound commands while the actor has no active channel', () => {
    const built = authority({ activeChannelID: null })
    for (const command of ['set-volume', 'restore-volume', 'reset-volume', 'kick-voice'] as const) expect(refusalFor(command, built)).toBe('room-contradiction')
    expect(refusalFor('open-profile', built)).toBeNull()
  })

  it('keeps the kick behind the administrator role and allows it for a confirmed admin', () => {
    expect(refusalFor('kick-voice', authority({ actorRole: 'MEMBER' }))).toBe('viewer-not-administrator')
    expect(refusalFor('open-profile', authority({ actorRole: 'MEMBER' }))).toBeNull()
    expect(refusalFor('kick-voice', authority())).toBeNull()
  })
})