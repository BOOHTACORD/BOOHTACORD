import { describe, expect, it } from 'vitest'
import { admissionOf, sameToken, stampOf } from './participant_surface_stamp'
import type { ParticipantVolumeTarget, VoiceVolumeParticipant } from '../voice/participant_volume/types'
// Focused regressions for the captured entry identity (issue #963 U09 B split): the stamp and the
// world admission are value copies taken before the reveal, so an in-place row mutation cannot reach
// a captured token and any single changed field refuses at the hand-off's live re-admission. The
// bridge's own specs keep the end-to-end refusal contract; these pin the leaf's edges directly.
const row = (token?: ParticipantVolumeTarget): VoiceVolumeParticipant => ({
  accountId: 'qa-member', deafened: false, id: 'session-1', microphoneMuted: false, name: 'qa-member', speaking: false, volume: 100, token,
})
describe('participant surface captured identity', () => {
  it('copies the session stamp as values so an in-place row mutation cannot reach it', () => {
    const live = row({ id: 'session-1', accountId: 'qa-member', scope: 1, source: 1 })
    const stamp = stampOf(live)
    live.id = 'session-2'
    live.token = { id: 'session-2', accountId: 'qa-member', scope: 1, source: 1 }
    expect(stamp.id).toBe('session-1')
    expect(stamp.token).toEqual({ id: 'session-1', accountId: 'qa-member', scope: 1, source: 1 })
  })
  it('stamps a token-less row as no session', () => {
    expect(stampOf(row()).id).toBe('session-1')
    expect(stampOf(row()).token).toBeNull()
  })
  it('admits the very same token on all four fields and refuses any single field changed', () => {
    const token: ParticipantVolumeTarget = { id: 'session-1', accountId: 'qa-member', scope: 1, source: 1 }
    expect(sameToken(token, { id: 'session-1', accountId: 'qa-member', scope: 1, source: 1 })).toBe(true)
    expect(sameToken(token, { id: 'session-2', accountId: 'qa-member', scope: 1, source: 1 })).toBe(false)
    expect(sameToken(token, { id: 'session-1', accountId: 'qa-other', scope: 1, source: 1 })).toBe(false)
    expect(sameToken(token, { id: 'session-1', accountId: 'qa-member', scope: 2, source: 1 })).toBe(false)
    expect(sameToken(token, { id: 'session-1', accountId: 'qa-member', scope: 1, source: 2 })).toBe(false)
  })
  it('treats two token-less rows as the same no-session stamp and refuses a mixed presence', () => {
    expect(sameToken(null, null)).toBe(true)
    expect(sameToken(null, undefined)).toBe(true)
    expect(sameToken(undefined, undefined)).toBe(true)
    expect(sameToken(null, { id: 'session-1', accountId: 'qa-member', scope: 1, source: 1 })).toBe(false)
    expect(sameToken({ id: 'session-1', accountId: 'qa-member', scope: 1, source: 1 }, null)).toBe(false)
  })
  it('captures the world admission with an unknown actor failing closed', () => {
    expect(admissionOf('qa-self', 'qa-voice')).toEqual({ actor: 'qa-self', room: 'qa-voice' })
    expect(admissionOf(null, 'qa-voice')).toEqual({ actor: null, room: 'qa-voice' })
    expect(admissionOf(undefined, null)).toEqual({ actor: null, room: null })
  })
})