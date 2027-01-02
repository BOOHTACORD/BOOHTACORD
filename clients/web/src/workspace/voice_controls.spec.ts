import { describe, expect, it, vi } from 'vitest'

const audioSettings = { loadInput: vi.fn().mockResolvedValue(undefined), loadProcessing: vi.fn().mockResolvedValue(undefined), select: vi.fn() }
const voiceConnection = { active: null, join: vi.fn().mockResolvedValue(undefined), setInputDevice: vi.fn(), setAudioProcessing: vi.fn(), leave: vi.fn(), leaveByUser: vi.fn(), startScreen: vi.fn() }

vi.mock('../channel/topology_store', () => ({ useTopologyStore: () => ({ topology: null }) }))
vi.mock('../voice/audio_settings_store', () => ({ useAudioSettingsStore: () => audioSettings }))
vi.mock('../voice/activation_store', () => ({ useVoiceActivationStore: () => ({ stop: vi.fn() }) }))
vi.mock('../voice/connection_store', () => ({ useVoiceConnectionStore: () => voiceConnection }))
vi.mock('../voice/navigation_store', () => ({ useVoiceNavigationStore: () => ({ clearActiveVoice: vi.fn(), selectedSurface: { kind: 'NONE' } }) }))

import { useWorkspaceVoiceControls } from './voice_controls'

describe('workspace voice controls', () => {
  it('distinguishes explicit leave from channel switch and logout', async () => {
    const controls = useWorkspaceVoiceControls()
    voiceConnection.leaveByUser.mockImplementationOnce(stop => stop())
    await controls.leaveVoiceByUser()
    expect(controls.voiceActivation.stop).toHaveBeenCalledWith(false)
    expect(voiceConnection.leave).not.toHaveBeenCalled()
    await controls.leaveVoice()
    Object.assign(voiceConnection, { active: { channelId: 'prior' } })
    voiceConnection.leave.mockImplementationOnce(() => { voiceConnection.active = null })
    await controls.joinVoice('voice-2')
    expect(voiceConnection.leave).toHaveBeenCalledTimes(2)
    expect(voiceConnection.leaveByUser).toHaveBeenCalledTimes(1)
  })

  it('loads account audio-processing settings before joining voice', async () => {
    const controls = useWorkspaceVoiceControls()

    await controls.joinVoice('voice-1')

    expect(audioSettings.loadInput).toHaveBeenCalledWith(voiceConnection.setInputDevice)
    expect(audioSettings.loadInput.mock.invocationCallOrder[0]).toBeLessThan(voiceConnection.join.mock.invocationCallOrder[0])
    expect(audioSettings.loadProcessing).toHaveBeenCalledWith(voiceConnection.setAudioProcessing)
    expect(audioSettings.loadProcessing.mock.invocationCallOrder[0]).toBeLessThan(voiceConnection.join.mock.invocationCallOrder[0])
  })
})
