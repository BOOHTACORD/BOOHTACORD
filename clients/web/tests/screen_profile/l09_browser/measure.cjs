const assert = require('node:assert/strict')

async function selectedPaths(tab) {
  return tab.evaluate(async () => {
    const candidates = []
    for (const peer of window.l09PeerTransports) {
      const report = await peer.getStats()
      for (const row of report.values()) {
        if (row.type !== 'transport' || !row.selectedCandidatePairId) continue
        const pair = report.get(row.selectedCandidatePairId)
        const remote = pair && report.get(pair.remoteCandidateId)
        if (remote) {
          candidates.push({
            address: remote.address, port: remote.port, protocol: remote.protocol,
            rttMs: pair.currentRoundTripTime == null ? null : pair.currentRoundTripTime * 1000,
          })
        }
      }
    }
    return candidates
  })
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return null
  const center = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[center] : (sorted[center - 1] + sorted[center]) / 2
}

function delta(after, before) {
  return Number.isFinite(after) && Number.isFinite(before) && after >= before ? after - before : null
}

async function readMedia(actors, sfu) {
  const atMs = performance.now()
  const samples = await Promise.all(actors.members.map(async member => {
    const [screen, voice, paths] = await Promise.all([
      actors.screenSnapshot(member), actors.voiceSnapshot(member), selectedPaths(actors.page(member)),
    ])
    const directUdp = paths.length > 0 && paths.every(path =>
      path.address === sfu && path.port === 7882 && path.protocol === 'udp')
    return [member, { screen, voice, directUdp, rttMs: median(paths.map(path => path.rttMs)) }]
  }))
  return { atMs, actors: Object.fromEntries(samples) }
}

function summarizeWindow(samples, actors, speaker, listener, control) {
  assert.ok(samples.length > 1, 'a media window requires multiple samples')
  const first = samples[0], last = samples.at(-1)
  const elapsedMs = last.atMs - first.atMs
  assert.ok(elapsedMs > 0)
  const media = actors.members.map(member => {
    const before = first.actors[member], after = last.actors[member]
    const bytesSent = delta(after.screen.rtp.bytesSent, before.screen.rtp.bytesSent)
    const bytesReceived = delta(after.screen.rtp.bytesReceived, before.screen.rtp.bytesReceived)
    return {
      member,
      directUdp: samples.every(sample => sample.actors[member].directUdp),
      sourceCorrect: after.screen.connected && after.screen.subscriptionActive &&
        after.screen.identityMatch && after.screen.sourceMatch,
      framesEncoded: delta(after.screen.outboundFramesEncoded, before.screen.outboundFramesEncoded),
      framesDecoded: delta(after.screen.inboundFramesDecoded, before.screen.inboundFramesDecoded),
      framesPresented: delta(after.screen.presentedFrameCallbacks, before.screen.presentedFrameCallbacks),
      sentKbps: bytesSent === null ? null : bytesSent * 8 / elapsedMs,
      receivedKbps: bytesReceived === null ? null : bytesReceived * 8 / elapsedMs,
      lostScreenPackets: delta(after.screen.rtp.packetsLost, before.screen.rtp.packetsLost),
      audioSent: delta(after.voice.sent, before.voice.sent),
      audioReceived: delta(after.voice.received, before.voice.received),
      audioEnergy: delta(after.voice.energy, before.voice.energy),
      rttMs: median(samples.map(sample => sample.actors[member].rttMs)),
    }
  })
  const screenViewers = media.filter(row => row.sourceCorrect && row.framesDecoded > 0 && row.framesPresented > 0).length
  const screenPublishers = media.filter(row => actors.publishers.has(row.member) && row.framesEncoded > 0).length
  const audioListeners = media.filter(row => row.member !== speaker && row.audioReceived > 0 && row.audioEnergy > 0).length
  const audioPacketsSent = media.find(row => row.member === speaker)?.audioSent
  const targets = Object.fromEntries([speaker, listener, control].map(member =>
    [member, media.find(row => row.member === member)?.rttMs ?? null]))
  const directUdp = media.filter(row => row.directUdp).length
  assert.equal(directUdp, actors.members.length)
  assert.equal(screenViewers, actors.members.length)
  assert.equal(screenPublishers, actors.publishers.size)
  assert.equal(audioListeners, actors.members.length - 1)
  assert.ok(audioPacketsSent > 0)
  return { elapsedMs, sampleCount: samples.length, directUdp, screenViewers, screenPublishers,
    audioListeners, audioPacketsSent, targets, media }
}

module.exports = { readMedia, summarizeWindow }
