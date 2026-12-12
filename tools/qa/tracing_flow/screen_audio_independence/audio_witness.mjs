import { expect } from '../../client_lifecycle/request.mjs'

export function observeAudio(receiver) {
  return receiver.evaluate(async () => {
    const audio = document.querySelector('.screen-viewer audio')
    const video = document.querySelector('.screen-viewer video.screen-player')
    const tracks = audio?.srcObject?.getAudioTracks() ?? []
    if (tracks.length !== 1) return null
    const [track] = tracks
    const rtp = window.__qaPeers
      .filter(peer => peer.connectionState === 'connected')
      .flatMap(peer => peer.getReceivers())
      .find(entry => entry.track === track || entry.track?.id === track.id)
    if (!rtp || track.readyState !== 'live' || track.muted) return null
    const inbound = [...(await rtp.getStats()).values()]
      .find(report => report.type === 'inbound-rtp' && report.kind === 'audio')
    if (!inbound || !Number.isFinite(inbound.packetsReceived)
      || !Number.isFinite(inbound.totalAudioEnergy)) return null
    return {
      track: track.id,
      frames: video?.getVideoPlaybackQuality()?.totalVideoFrames ?? 0,
      packets: inbound.packetsReceived,
      energy: inbound.totalAudioEnergy,
      playing: !audio.muted && !audio.paused && audio.volume > 0,
      muted: audio.muted,
    }
  })
}

export async function requireFlow(receiver, track, outputMuted = false) {
  let before
  await expect.poll(async () => {
    const after = await observeAudio(receiver)
    if (!after || after.track !== track || after.muted !== outputMuted
      || (!outputMuted && !after.playing) || after.frames === 0) return false
    before ??= after
    return after.packets > before.packets && after.energy > before.energy
  }, { timeout: 20000 }).toBe(true)
}
