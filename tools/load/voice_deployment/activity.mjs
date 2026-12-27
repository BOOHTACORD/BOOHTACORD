// Voice deployment TEXT and DM activity: one or five rooms, concurrent TEXT and DM publish
// per pair over the isolated localhost api alias. Fixed errors; no credentials, IDs or bodies.
import { measureDelivery } from './delivery.mjs'
import { randomUUID } from 'node:crypto'
import { api, origin, status } from '../../qa/client_lifecycle/request.mjs'


function fail(message) { throw new Error(message) }
function usableId(value) { return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value) }
function positiveInteger(value) { return Number.isInteger(value) && value > 0 }

function listed(result) {
  const body = result.body
  if (Array.isArray(body?.messages)) return body.messages
  return body && Array.isArray(body.order) && body.messages ? body.order.map(id => body.messages[id]) : []
}

function prove(result, messageId, senderId) {
  const matches = listed(result).filter(item => item?.id === messageId)
  if (matches.length !== 1 || matches[0].author_id !== senderId) fail('message not proven exactly once')
}

function plannedRooms(pages, actors, plan, count) {
  const { text_subjects: texts, dm_subjects: dms } = plan ?? {}
  if (!Array.isArray(texts) || texts.length !== count) fail('expected text subjects required')
  if (!Array.isArray(dms) || dms.length !== count) fail('expected dm subjects required')
  const senderByRoom = new Map()
  for (const entry of texts) {
    if (!Array.isArray(entry) || entry.length < 2 || !positiveInteger(entry[0]) || !positiveInteger(entry[1])) fail('malformed text subject')
    if (senderByRoom.has(entry[0])) fail('duplicate text room entry')
    senderByRoom.set(entry[0], entry[1])
  }
  const seenOrdinals = new Set()
  const seenPages = new Set()
  const seenActorIds = new Set()
  const rooms = []
  for (const entry of dms) {
    if (!Array.isArray(entry) || entry.length < 3 || !positiveInteger(entry[0]) || !positiveInteger(entry[1]) || !positiveInteger(entry[2])) {
      fail('malformed dm subject')
    }
    const [roomOrdinal, senderOrdinal, listenerOrdinal] = entry
    if (senderByRoom.get(roomOrdinal) !== senderOrdinal) fail('sender assignments must match per room')
    if (listenerOrdinal === senderOrdinal) fail('listener must differ from sender')
    if (rooms.some(room => room.roomOrdinal === roomOrdinal)) fail('duplicate dm room entry')
    for (const ordinal of [senderOrdinal, listenerOrdinal]) {
      if (seenOrdinals.has(ordinal)) fail('ordinal reused across rooms')
      const page = pages.get(ordinal)
      const actor = actors[ordinal - 1]
      if (!page || seenPages.has(page)) fail('page missing or reused')
      if (!actor || !usableId(actor.ID) || seenActorIds.has(actor.ID)) fail('actor missing or reused')
      seenOrdinals.add(ordinal); seenPages.add(page); seenActorIds.add(actor.ID)
    }
    rooms.push({ roomOrdinal, senderOrdinal, listenerOrdinal })
  }
  if (rooms.length !== count) fail('expected unique planned rooms required')
  return rooms
}

async function publishAndRead(sender, listener, senderId, path, body) {
  const request = { client_message_id: randomUUID(), body }
  const start = performance.now()
  const posted = await api(sender, path, 'POST', request)
  status(posted, 201)
  if (!usableId(posted.body?.id) || posted.body.author_id !== senderId || posted.body.body !== body) {
    fail('message invalid')
  }
  const readback = await api(listener, path)
  status(readback, 200)
  prove(readback, posted.body.id, senderId)
  return { id: posted.body.id, readbackMs: Math.round(performance.now() - start) }
}

async function runRoom(pages, actors, textId, room) {
  const sender = pages.get(room.senderOrdinal)
  const listener = pages.get(room.listenerOrdinal)
  const senderId = actors[room.senderOrdinal - 1].ID
  return Promise.all([
    measureDelivery(listener, 'text', textId, () =>
      publishAndRead(sender, listener, senderId, `/channels/${textId}/messages`, `synthetic-text-${randomUUID()}`)),
    measureDelivery(listener, 'dm', room.dmId, () =>
      publishAndRead(sender, listener, senderId, `/direct-messages/${room.dmId}/messages`, `synthetic-dm-${randomUUID()}`)),
  ])
}

export async function prepareActivity(pages, actors, textId, plan, singleRoom = false) {
  if (origin !== 'https://localhost:4810') fail('owned loopback required')
  if (!(pages instanceof Map) || !Array.isArray(actors)) fail('pages map and actors array required')
  if (!usableId(textId)) fail('text channel id required')
  const rooms = plannedRooms(pages, actors, plan, singleRoom ? 1 : 5)
  for (const room of rooms) {
    const listenerActor = actors[room.listenerOrdinal - 1]
    const created = await api(pages.get(room.senderOrdinal), '/direct-messages', 'POST', { participant_id: listenerActor.ID })
    status(created, 201)
    if (!usableId(created.body?.id)) fail('dm id unusable')
    room.dmId = created.body.id
  }
  return async function runActivity() {
    const timings = await Promise.all(rooms.map(room => runRoom(pages, actors, textId, room)))
    return {
      textMessages: timings.length, dmMessages: timings.length,
      textReadbackMs: timings.map(([text]) => text.readbackMs),
      textWsMs: timings.map(([text]) => text.wsMs),
      dmReadbackMs: timings.map(([, dm]) => dm.readbackMs),
      dmWsMs: timings.map(([, dm]) => dm.wsMs),
    }
  }
}
