import { describe, expect, it } from 'vitest'

import type { ScreenViewerCard } from '../../voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../voice/voice_volume_controls'
import { resolveRosterWatchSource, useRosterWatchGuard, type RosterWatchGuard, type RosterWatchSourceInput } from './watch_screen'

const guard: RosterWatchGuard = { session: 'qa-session-1', channel: 'qa-voice-1' }

function row(overrides: Partial<VoiceVolumeParticipant> = {}): VoiceVolumeParticipant {
  return { accountId: 'qa-member', deafened: false, id: 'qa-session-1', microphoneMuted: false, name: 'member', speaking: false, volume: 100, token: null, ...overrides }
}

function card(overrides: Partial<ScreenViewerCard> = {}): ScreenViewerCard {
  return { accountId: 'qa-member', hasAudio: true, id: 'qa-screen', participantId: 'qa-session-1', participantName: 'member', ...overrides }
}

function resolve(overrides: Partial<RosterWatchSourceInput> = {}): string | null {
  return resolveRosterWatchSource({ row: row(), guard, activeChannelID: 'qa-voice-1', screenSources: () => [card()], sourceIDs: ['qa-screen'], ...overrides })
}

describe('roster watch-screen selection', () => {
  it('chooses the very source the participant card previews for the row\'s live session', () => {
    expect(resolve()).toBe('qa-screen')
    const foreign = card({ id: 'qa-other-screen', participantId: 'qa-session-other' })
    expect(resolve({ screenSources: () => [foreign, card({ id: 'qa-screen-2' })], sourceIDs: ['qa-screen-2'] })).toBe('qa-screen-2')
  })

  it('refuses once the row left the roster or carries no verified account', () => {
    expect(resolve({ row: null })).toBeNull()
    expect(resolve({ row: row({ accountId: null }) })).toBeNull()
  })

  it('refuses a switched session at dispatch even when the publication reused the source id', () => {
    // The row reconnected under a new session while the owner's card kept the same source id.
    expect(resolve({ row: row({ id: 'qa-session-2' }), screenSources: () => [card({ participantId: 'qa-session-2' })], sourceIDs: ['qa-screen'] })).toBeNull()
  })

  it('refuses a switched room while the menu stays open across the actor move', () => {
    expect(resolve({ activeChannelID: 'qa-voice-2' })).toBeNull()
    expect(resolve({ guard: { session: 'qa-session-1', channel: null } })).toBeNull()
  })

  it('refuses a missing active room at dispatch even when the opening stamp carried none', () => {
    expect(resolve({ activeChannelID: null })).toBeNull()
    expect(resolve({ activeChannelID: null, guard: { session: 'qa-session-1', channel: null } })).toBeNull()
  })

  it('refuses a local, foreign-account or absent source and an unemitted choice', () => {
    expect(resolve({ screenSources: () => [card({ isLocal: true })] })).toBeNull()
    expect(resolve({ screenSources: () => [card({ accountId: 'qa-other' })] })).toBeNull()
    expect(resolve({ screenSources: () => [] })).toBeNull()
    expect(resolve({ sourceIDs: [] })).toBeNull()
    expect(resolve({ sourceIDs: ['qa-other-screen'] })).toBeNull()
  })
})

describe('roster watch guard composition', () => {
  it('captures the opening session and room and forwards the one verified choice exactly once', () => {
    const dispatched: string[] = []
    const watch = useRosterWatchGuard({ rowFor: (accountID) => (accountID === 'qa-member' ? row() : null), activeChannelID: () => 'qa-voice-1', screenSources: () => [card()], dispatch: (id) => dispatched.push(id) })
    watch.capture('qa-member')
    watch.watchScreenFromMenu(['qa-screen'])
    expect(dispatched).toEqual(['qa-screen'])
  })

  it('refuses a session switched under source-id reuse after the opening capture', () => {
    const dispatched: string[] = []
    let sessionId = 'qa-session-1'
    const watch = useRosterWatchGuard({ rowFor: (accountID) => (accountID === 'qa-member' ? row({ id: sessionId }) : null), activeChannelID: () => 'qa-voice-1', screenSources: () => [card({ participantId: sessionId })], dispatch: (id) => dispatched.push(id) })
    watch.capture('qa-member')
    sessionId = 'qa-session-2'
    watch.watchScreenFromMenu(['qa-screen'])
    expect(dispatched).toEqual([])
  })

  it('refuses a missing active room at dispatch even when the opening capture carried none', () => {
    const dispatched: string[] = []
    const watch = useRosterWatchGuard({ rowFor: (accountID) => (accountID === 'qa-member' ? row() : null), activeChannelID: () => null, screenSources: () => [card()], dispatch: (id) => dispatched.push(id) })
    watch.capture('qa-member')
    watch.watchScreenFromMenu(['qa-screen'])
    expect(dispatched).toEqual([])
  })
})