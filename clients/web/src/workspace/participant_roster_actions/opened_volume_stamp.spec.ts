import { describe, expect, it } from 'vitest'
import { useOpenedVolumeStamp } from './opened_volume_stamp'
import type { ParticipantVolumeTarget, VoiceVolumeParticipant } from '../../voice/voice_volume_controls'

const STALE = 'Настройки громкости устарели — закройте и откройте профиль заново, чтобы настроить их.'
const DEPARTED = 'Участник вышел из голосового канала — настройка недоступна'
const TOKEN: ParticipantVolumeTarget = { id: 'session-1', accountId: 'acc', scope: 2, source: 3 }

function row(id: string, token: ParticipantVolumeTarget | null = TOKEN): VoiceVolumeParticipant {
  return { accountId: 'acc', deafened: false, id, microphoneMuted: false, name: id, speaking: false, volume: 100, token }
}

function openStamp(captured: VoiceVolumeParticipant | null, selected: VoiceVolumeParticipant | null, opened = true, channel: string | null = 'voice'): string | null {
  const state = useOpenedVolumeStamp({ selectedRow: () => selected, openedFromVoiceRoster: () => opened, activeChannelID: () => channel })
  state.captured.value = captured
  return state.unavailableReason.value
}

describe('opened roster volume stamp admission', () => {
  it('offers no reason while the open profile did not come from the voice roster or no channel is active', () => {
    expect(openStamp(row('s1'), row('s1'), false)).toBeNull()
    expect(openStamp(row('s1'), row('s1'), true, null)).toBeNull()
  })
  it('names the departed row when the selected participant left the roster', () => {
    expect(openStamp(row('s1'), null)).toBe(DEPARTED)
  })
  it('refuses a replaced session stamp with the reopen reason', () => {
    const replaced = row('s1', { id: 'session-2', accountId: 'acc', scope: 2, source: 3 })
    expect(openStamp(row('s1'), replaced)).toBe(STALE)
  })
  it('refuses an advanced owner scope or source stamp', () => {
    expect(openStamp(row('s1'), row('s1', { id: 'session-1', accountId: 'acc', scope: 3, source: 3 }))).toBe(STALE)
    expect(openStamp(row('s1'), row('s1', { id: 'session-1', accountId: 'acc', scope: 2, source: 4 }))).toBe(STALE)
  })
  it('admits the very same stamp even as a fresh record', () => {
    expect(openStamp(row('s1', { ...TOKEN }), row('s1', { ...TOKEN }))).toBeNull()
  })
  it('treats token-less rows as one no-session stamp and refuses a gained session', () => {
    expect(openStamp(row('s1', null), row('s1', null))).toBeNull()
    expect(openStamp(row('s1', null), row('s1'))).toBe(STALE)
  })
  it('stays silent while nothing is captured', () => {
    expect(openStamp(null, row('s1'))).toBeNull()
  })
})