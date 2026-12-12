import { Track, type Room } from 'livekit-client'
import { installSyntheticInputs } from '../audio/synthetic_inputs'

export function createMatrixVoiceProbe(room: () => Room | null) {
  let source: string | null = null
  let dispose: (() => void) | null = null
  let element: HTMLMediaElement | null = null

  function getRoom() {
    const active = room()
    if (!active) throw new Error('an open matrix room is required')
    return active
  }

  const inbound = () => source === null ? undefined :
    room()?.remoteParticipants.get(source)?.getTrackPublication(Track.Source.Microphone)

  async function publish() {
    if (dispose) throw new Error('the synthetic voice source is already active')
    const active = getRoom()
    const synthetic = installSyntheticInputs()
    const release = synthetic.dispose
    dispose = release
    try {
      const inputs = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (dispose !== release || room() !== active) throw new Error('the matrix voice source was stopped')
      const [capture] = inputs.getAudioTracks()
      if (!capture) throw new Error('the synthetic voice input has no audio track')
      await active.localParticipant.publishTrack(capture, { source: Track.Source.Microphone })
    } catch (error) {
      release()
      if (dispose === release) dispose = null
      throw error
    }
  }

  function select(identity: string) {
    if (source === identity) return true
    if (source !== null) throw new Error('voice permits one designated speaker per listener')
    const publication = getRoom().remoteParticipants.get(identity)?.getTrackPublication(Track.Source.Microphone)
    if (!publication) return false
    publication.setSubscribed(true)
    source = identity
    return true
  }

  async function snapshot() {
    const incoming = inbound()?.track
    if (incoming && !element) {
      element = incoming.attach()
      document.body.appendChild(element)
    }
    const publication = getRoom().localParticipant.getTrackPublication(Track.Source.Microphone)
    const [sent, received] = await Promise.all([
      publication?.audioTrack?.getRTCStatsReport(), incoming?.getRTCStatsReport(),
    ])
    const samples = { sent: 0, received: 0, energy: 0 }
    for (const row of sent?.values() ?? []) {
      if (row.type === 'outbound-rtp' && row.kind === 'audio') samples.sent += row.packetsSent ?? 0
    }
    for (const row of received?.values() ?? []) {
      if (row.type !== 'inbound-rtp' || row.kind !== 'audio') continue
      samples.received += row.packetsReceived ?? 0
      samples.energy += row.totalAudioEnergy ?? 0
    }
    return samples
  }

  function stop() {
    const subscription = inbound()
    if (element) subscription?.track?.detach(element)
    element?.remove()
    element = null
    subscription?.setSubscribed(false)
    dispose?.()
    dispose = null
    source = null
  }

  return { publish, select, snapshot, stop }
}
