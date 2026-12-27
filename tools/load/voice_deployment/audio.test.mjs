import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { verifyVoiceWindow, writeSyntheticMicrophone } from './audio.mjs'

const sample = { packetsSent: 0, packetsReceived: 0, samplesReceived: 0, audioEnergy: 0 }

function fixture(size = 2, count = 5) {
  const rooms = Array.from({ length: count }, (_, room) => ({
    sender_ordinal: room * size + 1,
    listener_ordinals: Array.from({ length: size - 1 }, (_, actor) => room * size + actor + 2),
  }))
  const before = new Map()
  const after = new Map()
  for (const { sender_ordinal: sender, listener_ordinals: listeners } of rooms) {
    before.set(sender, { ...sample })
    after.set(sender, { ...sample, packetsSent: 12 })
    for (const listener of listeners) {
      before.set(listener, { ...sample })
      after.set(listener, { ...sample, packetsReceived: 12, samplesReceived: 4000, audioEnergy: 0.1 })
    }
  }
  return { rooms, before, after }
}

test('one packed room is explicit and requires exactly 20 actors', () => {
  const { rooms, before, after } = fixture(20, 1)
  assert.throws(() => verifyVoiceWindow(rooms, before, after, 20))
  assert.deepEqual(verifyVoiceWindow(rooms, before, after, 20, true), {
    rooms: 1, sendersAdvancing: 1, listenersAdvancing: 18,
  })
  const short = fixture(19, 1)
  assert.throws(() => verifyVoiceWindow(short.rooms, short.before, short.after, 19, true))
})

for (const size of [2, 20]) {
  test('each planned participant has media progress in five rooms of ' + size, () => {
    const { rooms, before, after } = fixture(size)
    assert.deepEqual(verifyVoiceWindow(rooms, before, after), {
      rooms: 5, sendersAdvancing: 5, listenersAdvancing: 5 * (size - 1),
    })
  })
}
for (const [label, change] of [
  ['zero audio energy', ({ after }) => { after.get(2).audioEnergy = 0 }],
  ['absent participant', ({ before }) => before.delete(2)],
  ['unplanned participant', ({ after }) => after.set(11, sample)],
  ['duplicate ordinal', ({ rooms }) => { rooms[1].listener_ordinals[0] = 2 }],
  ['inactive sender', ({ after }) => { after.get(1).packetsSent = 0 }],
  ['publishing listener', ({ after }) => { after.get(2).packetsSent = 1 }],
  ['invalid packet count', ({ after }) => { after.get(2).packetsReceived = 1.5 }],
  ['non-finite sample', ({ after }) => { after.get(2).audioEnergy = Infinity }],
  ['decreasing packet count', ({ before }) => { before.get(2).packetsReceived = 13 }],
  ['incomplete room set', ({ rooms }) => rooms.pop()],
]) {
  test('rejects ' + label, () => {
    const inputs = fixture()
    change(inputs)
    assert.throws(() => verifyVoiceWindow(inputs.rooms, inputs.before, inputs.after))
  })
}
test('generates an exclusive non-silent 48 kHz mono PCM fixture', () => {
  const directory = mkdtempSync(join(tmpdir(), 'boohta-voice-test-'))
  let path
  try {
    path = writeSyntheticMicrophone(directory)
    const data = readFileSync(path)
    assert.equal(data.toString('ascii', 0, 4), 'RIFF')
    assert.equal(data.toString('ascii', 8, 12), 'WAVE')
    assert.equal(data.readUInt16LE(20), 1)
    assert.equal(data.readUInt16LE(22), 1)
    assert.equal(data.readUInt32LE(24), 48000)
    assert.equal(data.readUInt16LE(34), 16)
    assert.equal(data.readUInt32LE(40), data.length - 44)
    assert.ok(data.subarray(44).some(byte => byte !== 0))
    assert.throws(() => writeSyntheticMicrophone(directory), { code: 'EEXIST' })
  } finally {
    if (path) unlinkSync(path)
    rmdirSync(directory)
  }
})
test('exempts only the one listener with independent reconnect proof', () => {
  const { rooms, before, after } = fixture()
  before.get(2).packetsReceived = 100
  assert.deepEqual(verifyVoiceWindow(rooms, before, after, 2), {
    rooms: 5, sendersAdvancing: 5, listenersAdvancing: 4,
  })
  assert.throws(() => verifyVoiceWindow(rooms, before, after, 1))
  assert.throws(() => verifyVoiceWindow(rooms, before, after, 11))
  after.get(4).audioEnergy = 0
  assert.throws(() => verifyVoiceWindow(rooms, before, after, 2))
})
