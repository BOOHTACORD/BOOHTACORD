import { describe, expect, it, vi } from 'vitest'
import { context, trace } from '@opentelemetry/api'
import { ZoneContextManager } from '@opentelemetry/context-zone'
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'

import { connectLiveKitRoom, type VoiceRoom } from './livekit_gateway'
import { VoiceSession, type RoomJoiner, type VoiceAdmission } from './voice_session'

const credential = { url: 'wss://rtc.example', token: 'test-token', expiresAt: '2026-09-24T12:00:00Z' }

function makeRoom(): VoiceRoom {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn().mockResolvedValue(undefined),
    on: vi.fn().mockReturnThis(),
    switchActiveDevice: vi.fn().mockResolvedValue(true),
    localParticipant: {
      setMicrophoneEnabled: vi.fn().mockResolvedValue(undefined),
    },
  }
}

function makeAdmission(): VoiceAdmission {
  return {
    acquire: vi.fn().mockResolvedValue({ id: 'lease-1', channelId: 'voice-1', transferred: false }),
    credential: vi.fn().mockResolvedValue(credential),
    release: vi.fn().mockResolvedValue(undefined),
  }
}

describe('listener-only voice join', () => {
  it('connects without requesting or publishing microphone audio', async () => {
    const room = makeRoom()

    await expect(connectLiveKitRoom(credential, () => room, undefined, undefined, 'listener')).resolves.toMatchObject({ microphone: 'MUTED' })

    expect(room.connect).toHaveBeenCalledWith(credential.url, credential.token, { autoSubscribe: false })
    expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled()
  })

  it('passes listener mode through the leased voice session', async () => {
    const admission = makeAdmission()
    const room = makeRoom()
    const joinRoom: RoomJoiner = vi.fn().mockResolvedValue({ room, microphone: 'MUTED' })
    const session = new VoiceSession(admission, joinRoom)

    await expect(session.join('voice-1', false, 'listener')).resolves.toMatchObject({ microphone: 'MUTED', channelId: 'voice-1' })

    expect(joinRoom).toHaveBeenCalledWith(credential, expect.any(Object), 'listener', 'default', expect.objectContaining({ refreshCredential: expect.any(Function) }))
    expect(admission.release).not.toHaveBeenCalled()
  })
})

it('keeps the AFK trigger on actual admission terminals and leaves ordinary listener joins untagged', async () => {
  context.setGlobalContextManager(new ZoneContextManager().enable())
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  trace.setGlobalTracerProvider(provider)
  const admission = makeAdmission()
  vi.mocked(admission.acquire).mockRejectedValueOnce(new Error('unavailable'))
  const afk = new VoiceSession(admission, vi.fn().mockResolvedValue({ room: makeRoom(), microphone: 'MUTED' }))
  const normal = new VoiceSession(makeAdmission(), vi.fn().mockResolvedValue({ room: makeRoom(), microphone: 'MUTED' }))
  const retryOwner = { trigger: 'afk_move' as const }
  try {
    await expect(afk.join('voice-1', true, 'listener', undefined, undefined, retryOwner)).rejects.toThrow('unavailable')
    await afk.join('voice-1', true, 'listener', undefined, undefined, retryOwner)
    await normal.join('voice-1', false, 'listener')
    const terminals = exporter.getFinishedSpans().filter(span => span.name === 'voice.join' && span.attributes['app.flow.record'] === 'terminal')
    expect(terminals.map(span => span.attributes['app.voice.join.trigger'])).toEqual(['afk_move', 'afk_move', undefined])
    expect(terminals.map(span => span.attributes['app.flow.outcome'])).toEqual(['failed', 'success', 'success'])
    expect(terminals[0].attributes['app.flow.id']).toBe(terminals[1].attributes['app.flow.id'])
    expect(terminals.map(span => span.attributes['app.flow.attempt'])).toEqual([1, 2, 1])
  } finally {
    await afk.leave()
    await normal.leave()
    await provider.shutdown()
    trace.disable()
    context.disable()
  }
})
