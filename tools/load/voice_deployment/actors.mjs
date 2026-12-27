import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { freemem } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { observeWindow } from './voice_window.mjs'
import { api, chromium, expect, origin } from '../../qa/client_lifecycle/request.mjs'
import { openActor } from './open_actor.mjs'
import { writeSyntheticMicrophone } from './audio.mjs'

let stage = 'origin'
let browser

async function roomsExact(page, actors, roomIds, rooms) {
  await expect.poll(async () => {
    const result = await api(page, '/voice/participants')
    if (result.status !== 200 || !Array.isArray(result.body?.channels)) return false
    return rooms.every(({ actor_ordinals: ordinals }, index) => {
      const row = result.body.channels.find(item => item.channel_id === roomIds[index])
      const expected = new Set(ordinals.map(ordinal => actors[ordinal - 1].ID))
      const actual = new Set(row?.participants.map(actor => actor.account_id))
      return row?.participants.length === expected.size && actual.size === expected.size
        && [...actual].every(account => expected.has(account))
    })
  }, { timeout: 20000 }).toBe(true)
}

try {
  if (process.env.QA_PRIVATE_PIPE !== '1' || process.stdout.isTTY || origin !== 'https://localhost:4810') {
    throw new Error('private-loopback-required')
  }
  stage = 'actor-manifest'
  const { directory, actors, roomIds, rooms, windowMs, activity, reconnectOrdinal, singleRoom = false } = JSON.parse(readFileSync(0, 'utf8'))
  const expectedRooms = singleRoom ? 1 : 5
  if (typeof singleRoom !== 'boolean' || (singleRoom && (actors.length !== 20 || !reconnectOrdinal))
    || typeof directory !== 'string' || directory.length === 0 || !Array.isArray(actors)
    || (actors.length < 10 || actors.length > 100 || actors.length % 5 !== 0) || roomIds.length !== expectedRooms || rooms.length !== expectedRooms
    || !Number.isInteger(windowMs) || windowMs < 2000 || windowMs > 60000) throw new Error('invalid-diagnostic')
  stage = 'browser-launch'
  const tone = writeSyntheticMicrophone(directory)
  browser = await chromium.launch({ headless: true, args: [
    '--allow-loopback-in-peer-connection', '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=' + tone,
  ] })
  const reconnect = reconnectOrdinal ? await import('./reconnect.mjs') : null
  if (reconnect && (!activity || !rooms.some(room => room.listener_ordinals.includes(reconnectOrdinal)))) {
    throw new Error('invalid-reconnect-target')
  }
  const pages = new Map()
  const joinMs = []
  // Keep the real per-source login budget in force for the hundred-actor run.
  const loginIntervalMs = actors.length > 10 ? 10000 : 0
  let nextLoginMs = 0
  for (const [index, room] of rooms.entries()) {
    const roomName = 'LoadVoice' + index
    for (const ordinal of room.actor_ordinals) {
      await delay(Math.max(0, nextLoginMs - performance.now()))
      if (freemem() < 8 * 1024 ** 3) throw new Error('host-memory-floor')
      nextLoginMs = performance.now() + loginIntervalMs
      stage = ordinal === room.sender_ordinal ? 'join-synthetic-sender' : 'join-listener'
      const actor = await openActor(browser, actors[ordinal - 1], roomName, roomIds[index], ordinal === room.sender_ordinal, ordinal,
        ordinal === reconnectOrdinal ? reconnect.installVoiceSocketWatch : undefined,
        ms => writeFileSync(join(directory, 'voice-login-backoff.json'), JSON.stringify({
          ordinal, ms, until: Date.now() + ms,
        })))
      pages.set(ordinal, actor.page)
      joinMs.push(actor.joinMs)
      if (actors.length > 10) writeFileSync(join(directory, 'joined.count'), String(pages.size))
    }
  }
  if (freemem() < 8 * 1024 ** 3) throw new Error('host-memory-floor')
  stage = 'roster-before-window'
  const first = pages.get(rooms[0].sender_ordinal)
  await roomsExact(first, actors, roomIds, rooms)
  stage = 'prepare-activity'
  const runActivity = activity
    ? await (await import('./activity.mjs')).prepareActivity(pages, actors, activity.textId, activity, singleRoom)
    : null
  stage = 'media-window'
  const report = await observeWindow({
    pages, rooms, singleRoom, windowMs, runActivity, reconnectOrdinal, reconnect: reconnect?.reconnectVoice,
  })
  stage = 'roster-after-window'
  await roomsExact(first, actors, roomIds, rooms)
  stage = 'leave-voice'
  // Keep the rooms concurrent, but do not burst 100 leave calls at once.
  await Promise.all(rooms.map(async room => {
    for (const ordinal of room.actor_ordinals) {
      const dock = pages.get(ordinal).getByTestId('voice-dock')
      await dock.getByRole('button', { name: 'Выйти из голосового канала', exact: true }).click()
    }
  }))
  stage = 'empty-roster'
  await roomsExact(first, actors, roomIds, rooms.map(() => ({ actor_ordinals: [] })))
  process.stdout.write(JSON.stringify({ actors: pages.size, joinMs, ...report }))
} catch (error) {
  process.stderr.write(/^(?:reconnect-[a-z-]{1,45}|delivery-(?:text|dm)-timeout|host-memory-floor)$/.test(error?.message) ? error.message : stage)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
}
