import { describe, expect, it, vi } from 'vitest'

import { applyVoiceLeaseRevocation } from './voice_lease_realtime'

describe('targeted voice lease revocation', () => {
  it('does not end a healthy call for a different lease', async () => {
    const voice = { active: { leaseId: 'lease-current' }, revokeLease: vi.fn(async () => true) }
    const navigation = { clearActiveVoice: vi.fn() }
    await applyVoiceLeaseRevocation(voice, navigation, 'lease-other', 'KICK')
    expect(voice.revokeLease).not.toHaveBeenCalled()
    expect(navigation.clearActiveVoice).not.toHaveBeenCalled()
  })

  it('ends only the matching lease, keeps its reason and clears connected navigation', async () => {
    const voice = { active: { leaseId: 'lease-current' }, revokeLease: vi.fn(async () => true) }
    const navigation = { clearActiveVoice: vi.fn() }
    await applyVoiceLeaseRevocation(voice, navigation, 'lease-current', 'CHANNEL_CLOSED')
    expect(voice.revokeLease).toHaveBeenCalledWith('lease-current', 'CHANNEL_CLOSED')
    expect(navigation.clearActiveVoice).toHaveBeenCalledOnce()
  })

  it('passes a hint through during admission for a future exact lease match', async () => {
    const voice = { active: null, state: 'JOINING', revokeLease: vi.fn(async () => false) }
    const navigation = { clearActiveVoice: vi.fn() }
    await applyVoiceLeaseRevocation(voice, navigation, 'lease-pending', 'KICK')
    expect(voice.revokeLease).toHaveBeenCalledWith('lease-pending', 'KICK')
    expect(navigation.clearActiveVoice).not.toHaveBeenCalled()
  })

  it('moves to AFK when the matching lease was disconnected by the SFU first', async () => {
    const voice = { active: null, state: 'ERROR', revokeLease: vi.fn(async () => true) }
    const navigation = { clearActiveVoice: vi.fn() }
    const move = vi.fn(async () => {})

    await applyVoiceLeaseRevocation(voice, navigation, 'lease-source', 'AFK_MOVE', 'afk', move)

    expect(voice.revokeLease).toHaveBeenCalledWith('lease-source', 'AFK_MOVE')
    expect(navigation.clearActiveVoice).toHaveBeenCalledOnce()
    expect(move).toHaveBeenCalledExactlyOnceWith('afk')
  })

  it('does not move into AFK when the connection owner rejects a late lease', async () => {
    const voice = { active: null, state: 'ERROR', revokeLease: vi.fn(async () => false) }
    const navigation = { clearActiveVoice: vi.fn() }
    const move = vi.fn(async () => {})

    await applyVoiceLeaseRevocation(voice, navigation, 'lease-stale', 'AFK_MOVE', 'afk', move)

    expect(navigation.clearActiveVoice).not.toHaveBeenCalled()
    expect(move).not.toHaveBeenCalled()
  })

  it('does not move into AFK after an explicit leave', async () => {
    const voice = { active: null, state: 'IDLE', revokeLease: vi.fn(async () => true) }
    const navigation = { clearActiveVoice: vi.fn() }
    const move = vi.fn(async () => {})

    await applyVoiceLeaseRevocation(voice, navigation, 'lease-left', 'AFK_MOVE', 'afk', move)

    expect(voice.revokeLease).not.toHaveBeenCalled()
    expect(move).not.toHaveBeenCalled()
  })

  it('lets a newer active call win during late AFK revocation', async () => {
    const voice = { active: null as { leaseId: string } | null, state: 'ERROR', revokeLease: async () => {
      voice.active = { leaseId: 'lease-new' }
      voice.state = 'CONNECTED'
      return true
    } }
    const navigation = { clearActiveVoice: vi.fn() }
    const move = vi.fn(async () => {})

    await applyVoiceLeaseRevocation(voice, navigation, 'lease-source', 'AFK_MOVE', 'afk', move)

    expect(navigation.clearActiveVoice).not.toHaveBeenCalled()
    expect(move).not.toHaveBeenCalled()
  })
})
