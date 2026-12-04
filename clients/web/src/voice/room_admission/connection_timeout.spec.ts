import { describe, expect, it, vi } from 'vitest'
import { connectLiveKitRoom, type VoiceRoom } from '../livekit_gateway'

const credential = { url: 'wss://rtc.example', token: 'temporary', expiresAt: '2026-09-17T12:00:00Z' }

function room(microphone: () => Promise<unknown>): VoiceRoom {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn().mockResolvedValue(undefined),
    on: vi.fn(),
    switchActiveDevice: vi.fn().mockResolvedValue(true),
    localParticipant: { setMicrophoneEnabled: vi.fn(microphone) },
  }
}

describe('voice admission deadlines', () => {
  it('closes an unresponsive media connection instead of leaving the join pending', async () => {
    vi.useFakeTimers()
    try {
      const fakeRoom = room(async () => undefined)
      vi.mocked(fakeRoom.connect).mockImplementation(() => new Promise<void>(() => undefined))
      const result = connectLiveKitRoom(credential, () => fakeRoom, undefined, 1000)
      const rejected = expect(result).rejects.toThrow('Превышено время ожидания голосового подключения.')
      await vi.advanceTimersByTimeAsync(0)
      expect(fakeRoom.connect).toHaveBeenCalledOnce()
      await vi.advanceTimersByTimeAsync(1000)
      await rejected
      expect(fakeRoom.disconnect).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })

  it('closes a joined room when microphone capture does not settle', async () => {
    vi.useFakeTimers()
    try {
      const fakeRoom = room(() => new Promise<never>(() => undefined))
      const result = connectLiveKitRoom(credential, () => fakeRoom, undefined, 1000)
      const rejected = expect(result).rejects.toThrow('Превышено время ожидания голосового подключения.')
      await vi.advanceTimersByTimeAsync(0)
      expect(fakeRoom.connect).toHaveBeenCalledOnce()
      expect(fakeRoom.localParticipant.setMicrophoneEnabled).toHaveBeenCalledOnce()
      await vi.advanceTimersByTimeAsync(1000)
      await rejected
      expect(fakeRoom.disconnect).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })
})
