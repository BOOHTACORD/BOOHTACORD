import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sampleScreen } from './screens.mjs'

// Deterministic 48 kHz PCM for Chromium fake audio capture. The local browser loops the short fixture.
export function writeSyntheticMicrophone(directory, seconds) {
  const rate = 48000
  const samples = Math.round(seconds * rate)
  const buffer = Buffer.allocUnsafe(44 + samples * 2)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + samples * 2, 4); buffer.write('WAVE', 8)
  buffer.write('fmt ', 12); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(samples * 2, 40)
  for (let n = 0; n < samples; n++) {
    const t = n / rate
    buffer.writeInt16LE(Math.round(32767 * (0.3 * Math.sin(2 * Math.PI * 440 * t) + 0.1 * Math.sin(2 * Math.PI * 880 * t))), 44 + n * 2)
  }
  const path = join(directory, 'synthetic-mic.wav')
  writeFileSync(path, buffer)
  return path
}

export async function voiceCounters(page) {
  return page.evaluate(async () => {
    const sample = { packetsSent: 0, packetsReceived: 0, samplesReceived: 0, audioEnergy: 0 }
    for (const peer of window.__qaPeers.filter(peer => peer.connectionState === 'connected')) {
      for (const item of (await peer.getStats()).values()) {
        if (item.kind !== 'audio') continue
        if (item.type === 'outbound-rtp') sample.packetsSent += item.packetsSent ?? 0
        if (item.type !== 'inbound-rtp') continue
        sample.packetsReceived += item.packetsReceived ?? 0
        sample.samplesReceived += item.totalSamplesReceived ?? 0
        sample.audioEnergy += item.totalAudioEnergy ?? 0
      }
    }
    return sample
  })
}

export async function joinSyntheticMicrophone(page, room, { channel, connected, expect }) {
  await channel(page, 'LoadVoice0', room)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await connected(page)
  const dock = page.getByTestId('voice-dock')
  const turnOn = dock.getByRole('button', { name: 'Включить микрофон', exact: true })
  if (await turnOn.isVisible()) await turnOn.click()
  await expect(dock.getByRole('button', { name: 'Выключить микрофон', exact: true })).toBeVisible()
  await expect.poll(async () => (await voiceCounters(page)).packetsSent, { timeout: 20000 }).toBeGreaterThan(0)
  console.log('stage=native-synthetic-microphone-sending')
}

export function verifyVoiceWindow(before, after, exemptIndex) {
  assert.ok(after[0].packetsSent > before[0].packetsSent, 'native-l10-synthetic-microphone-outbound')
  for (const [index, stats] of after.entries()) {
    if (index === 0 || index === exemptIndex) continue
    const start = before[index]
    assert.ok(stats.packetsReceived > start.packetsReceived && stats.samplesReceived > start.samplesReceived &&
      stats.audioEnergy > start.audioEnergy, 'native-l10-voice-listener ordinal ' + (index + 1))
  }
  return { syntheticMicrophonesAdvancing: 1, voiceListenersAdvancing: after.length - (exemptIndex === undefined ? 1 : 2) }
}

export async function sampleActor(page, login) {
  const [screen, voice, selected] = await Promise.all([sampleScreen(page), voiceCounters(page), page.evaluate(expected => {
    const labels = [...document.querySelectorAll('.screen-stage-label')].filter(node => node.getClientRects().length > 0)
    const label = labels[0]
    const text = label && [...label.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join('').trim()
    return labels.length === 1 && text === `Экран ${expected}`
  }, login)])
  return { selected, decoded: screen.decoded, rendered: screen.rendered, encoded: screen.encoded,
    packetsSent: voice.packetsSent, packetsReceived: voice.packetsReceived,
    samplesReceived: voice.samplesReceived, audioEnergy: voice.audioEnergy }
}

// Positive progress, not an SLO: every selected edge must decode and render more, and every
// publisher must encode more, across the whole measured window.
export function verifyMediaWindow(before, after, viewerIndexes, publisherIndexes) {
  for (const index of viewerIndexes) {
    assert.ok(after[index].selected !== false && after[index].decoded > before[index].decoded && after[index].rendered > before[index].rendered,
      'native-l10-selected-edge ordinal ' + (index + 1))
  }
  for (const index of publisherIndexes) {
    assert.ok(after[index].encoded > before[index].encoded, 'native-l10-publisher ordinal ' + (index + 1))
  }
}

export function observeMediaWindows(viewerIndexes, publisherIndexes, reconnectTarget) {
  let previous, reconnectStart, reconnectEnd = Infinity
  const otherViewers = viewerIndexes.filter(index => index !== reconnectTarget)
  return row => {
    if (row.fault === 'single-reconnect') {
      if (row.kind === 'fault-start') reconnectStart = row.observedAtMs
      if (row.kind === 'fault-complete') reconnectEnd = row.observedAtMs
    }
    if (row.kind !== 'sample' && row.kind !== 'final-sample') return
    if (previous) {
      const replacing = reconnectStart !== undefined && row.observedAtMs >= reconnectStart && previous.observedAtMs <= reconnectEnd
      verifyMediaWindow(previous.data, row.data, replacing ? otherViewers : viewerIndexes, publisherIndexes)
      verifyVoiceWindow(previous.data, row.data, replacing ? reconnectTarget : undefined)
    }
    previous = row
  }
}
