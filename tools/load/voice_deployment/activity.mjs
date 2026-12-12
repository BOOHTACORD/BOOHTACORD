// Voice deployment TEXT and DM activity: five independent rooms, concurrent TEXT and DM publish
// per pair over the isolated localhost api alias. Fixed errors; no credentials, IDs or bodies.
import { randomUUID } from 'node:crypto'
import { api, origin, status } from '../../qa/client_lifecycle/request.mjs'

const ROOM_COUNT = 5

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

function plannedRooms(pages, actors, plan) {
  const { text_subjects: texts, dm_subjects: dms } = plan ?? {}
  if (!Array.isArray(texts) || texts.length !== ROOM_COUNT) fail('five text subjects required')
  if (!Array.isArray(dms) || dms.length !== ROOM_COUNT) fail('five dm subjects required')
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
  if (rooms.length !== ROOM_COUNT) fail('five unique planned rooms required')
  return rooms
}

async function runRoom(pages, actors, textId, room) {
  const senderPage = pages.get(room.senderOrdinal)
  const listenerPage = pages.get(room.listenerOrdinal)
  const senderId = actors[room.senderOrdinal - 1].ID
  const textBody = `synthetic-text-${randomUUID()}`
  const dmBody = `synthetic-dm-${randomUUID()}`
  const [textResult, dmResult] = await Promise.all([
    api(senderPage, `/channels/${textId}/messages`, 'POST', { client_message_id: randomUUID(), body: textBody }),
    api(senderPage, `/direct-messages/${room.dmId}/messages`, 'POST', { client_message_id: randomUUID(), body: dmBody }),
  ])
  status(textResult, 201)
  status(dmResult, 201)
  if (!usableId(textResult.body?.id) || textResult.body.author_id !== senderId || textResult.body.body !== textBody) fail('text message invalid')
  if (!usableId(dmResult.body?.id) || dmResult.body.author_id !== senderId || dmResult.body.body !== dmBody) fail('dm message invalid')
  const [textList, dmList] = await Promise.all([
    api(listenerPage, `/channels/${textId}/messages`),
    api(listenerPage, `/direct-messages/${room.dmId}/messages`),
  ])
  status(textList, 200)
  status(dmList, 200)
  prove(textList, textResult.body.id, senderId)
  prove(dmList, dmResult.body.id, senderId)
}

export async function prepareActivity(pages, actors, textId, plan) {
  if (origin !== 'https://localhost:4810') fail('owned loopback required')
  if (!(pages instanceof Map) || !Array.isArray(actors)) fail('pages map and actors array required')
  if (!usableId(textId)) fail('text channel id required')
  const rooms = plannedRooms(pages, actors, plan)
  for (const room of rooms) {
    const listenerActor = actors[room.listenerOrdinal - 1]
    const created = await api(pages.get(room.senderOrdinal), '/direct-messages', 'POST', { participant_id: listenerActor.ID })
    status(created, 201)
    if (!usableId(created.body?.id)) fail('dm id unusable')
    room.dmId = created.body.id
  }
  return async function runActivity() {
    await Promise.all(rooms.map(room => runRoom(pages, actors, textId, room)))
    return { textMessages: ROOM_COUNT, dmMessages: ROOM_COUNT }
  }
}

export async function prepareRoomActivity(senderPage, listenerPage, sender, listener, textId) {
  if (origin !== 'https://localhost:4810') fail('owned loopback required')
  if (!senderPage || !listenerPage || senderPage === listenerPage) fail('two distinct pages required')
  if ([senderPage, listenerPage].some(page => !page.url().startsWith(origin + '/'))) fail('owned pages required')
  if (!sender || !listener || !usableId(sender.ID) || !usableId(listener.ID) || sender.ID === listener.ID) fail('distinct usable actors required')
  if (!usableId(textId)) fail('text channel id required')
  const created = await api(senderPage, '/direct-messages', 'POST', { participant_id: listener.ID })
  status(created, 201)
  if (!usableId(created.body?.id)) fail('dm id unusable')
  const pages = new Map([[1, senderPage], [2, listenerPage]])
  const actors = [sender, listener]
  const room = { roomOrdinal: 1, senderOrdinal: 1, listenerOrdinal: 2, dmId: created.body.id }
  return async function runRoomActivity() {
    await runRoom(pages, actors, textId, room)
    return { textMessages: 1, dmMessages: 1 }
  }
}
