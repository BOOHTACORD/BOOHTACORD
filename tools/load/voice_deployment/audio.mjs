// Issue #665 queued runtime: synthetic mic fixture, fail-closed getStats() sampling and
// ordinal-keyed window verification. Progress evidence only -- no SLO or capacity claims.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOM_COUNT = 5
const MIC_RATE = 48000
const SAMPLE_FIELDS = ['packetsSent', 'packetsReceived', 'samplesReceived', 'audioEnergy']

export function writeSyntheticMicrophone(directory) {
  assert.ok(typeof directory === 'string' && directory !== '', 'disposable directory required')
  const samples = MIC_RATE
  const buffer = Buffer.allocUnsafe(44 + samples * 2)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + samples * 2, 4); buffer.write('WAVE', 8)
  buffer.write('fmt ', 12); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(MIC_RATE, 24); buffer.writeUInt32LE(MIC_RATE * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(samples * 2, 40)
  for (let n = 0; n < samples; n++) {
    const t = n / MIC_RATE
    buffer.writeInt16LE(Math.round(32767 * (0.3 * Math.sin(2 * Math.PI * 440 * t) + 0.1 * Math.sin(2 * Math.PI * 880 * t))), 44 + n * 2)
  }
  const path = join(directory, 'synthetic-mic.wav')
  writeFileSync(path, buffer, { flag: 'wx' })
  return path
}

export async function sampleVoice(page, replacementOnly = false) {
  return page.evaluate(async onlyReplacement => {
    if (!Array.isArray(window.__qaPeers)) throw new Error('__qaPeers unavailable')
    const sample = { packetsSent: 0, packetsReceived: 0, samplesReceived: 0, audioEnergy: 0, txBytes: 0, rxBytes: 0 }
    const take = (report, field) => {
      const value = report[field]
      if (!Number.isFinite(value) || value < 0) throw new Error(`missing or invalid audio counter ${field}`)
      return value
    }
    const priorPeers = onlyReplacement ? window.__qaReconnect?.peers : []
    if (!priorPeers) throw new Error('reconnect-baseline-missing')
    for (const peer of window.__qaPeers) {
      if (priorPeers.includes(peer)) continue
      if (peer.connectionState !== 'connected') continue
      for (const item of (await peer.getStats()).values()) {
        if (item.kind !== 'audio') continue
        if (item.type === 'outbound-rtp') {
          sample.packetsSent += take(item, 'packetsSent')
          sample.txBytes += take(item, 'bytesSent')
        }
        if (item.type === 'inbound-rtp') {
          sample.rxBytes += take(item, 'bytesReceived')
          sample.packetsReceived += take(item, 'packetsReceived')
          sample.samplesReceived += take(item, 'totalSamplesReceived')
          sample.audioEnergy += take(item, 'totalAudioEnergy')
        }
      }
    }
    return sample
  }, replacementOnly)
}

function plannedOrdinals(rooms, singleRoom) {
  assert.ok(Array.isArray(rooms) && rooms.length === (singleRoom ? 1 : ROOM_COUNT), 'unexpected room count')
  const planned = new Set()
  let size = singleRoom ? 20 : null
  for (const room of rooms) {
    const ordinals = [room?.sender_ordinal, ...(Array.isArray(room?.listener_ordinals) ? room.listener_ordinals : [])]
    assert.ok(ordinals.length >= 2 && ordinals.length <= 20 && (size === null || size === ordinals.length),
      'each room holds 2..20 actors of uniform size')
    size = ordinals.length
    for (const ordinal of ordinals) {
      assert.ok(Number.isInteger(ordinal) && ordinal > 0 && !planned.has(ordinal),
        'planning requires unique positive integer ordinals')
      planned.add(ordinal)
    }
  }
  return planned
}

function readSnapshot(snapshot, planned, phase) {
  assert.ok(snapshot instanceof Map, `${phase} snapshot must be a Map`)
  assert.equal(snapshot.size, planned.size, `${phase} must map exactly the planned actors`)
  for (const [ordinal, value] of snapshot) {
    assert.ok(planned.has(ordinal), `${phase} snapshot has unplanned actor ${ordinal}`)
    for (const field of SAMPLE_FIELDS) {
      const counter = value?.[field]
      assert.ok((field === 'audioEnergy' ? Number.isFinite(counter) : Number.isInteger(counter)) && counter >= 0,
        `${phase} ordinal ${ordinal}: invalid ${field}`)
    }
  }
}

export function verifyVoiceWindow(rooms, before, after, recoveringListener, singleRoom = false) {
  const planned = plannedOrdinals(rooms, singleRoom)
  if (recoveringListener !== undefined) {
    assert.ok(rooms.some(room => room.listener_ordinals.includes(recoveringListener)),
      'the recovering actor must be a planned listener')
  }
  readSnapshot(before, planned, 'before')
  readSnapshot(after, planned, 'after')
  for (const ordinal of planned) {
    if (ordinal === recoveringListener) continue
    for (const field of SAMPLE_FIELDS) assert.ok(after.get(ordinal)[field] >= before.get(ordinal)[field],
      `ordinal ${ordinal}: decreasing ${field}`)
  }
  for (const room of rooms) {
    const sender = room.sender_ordinal
    assert.ok(after.get(sender).packetsSent > before.get(sender).packetsSent,
      `sender ${sender}: packetsSent must advance`)
    for (const listener of room.listener_ordinals) {
      if (listener === recoveringListener) continue
      const from = before.get(listener)
      const to = after.get(listener)
      assert.equal(to.packetsSent, from.packetsSent, `listener ${listener}: outbound delta must be zero`)
      assert.ok(to.packetsReceived > from.packetsReceived && to.samplesReceived > from.samplesReceived &&
        to.audioEnergy > from.audioEnergy, `listener ${listener}: received counters must advance`)
    }
  }
  // Every planned actor is validated above; each room contributes exactly one sender.
  return { rooms: rooms.length, sendersAdvancing: rooms.length,
    listenersAdvancing: planned.size - rooms.length - Number(recoveringListener !== undefined) }
}
