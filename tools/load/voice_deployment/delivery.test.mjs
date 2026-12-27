import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { watchDelivery, measureDelivery } from './delivery.mjs'

function socket(page, path = '/api/v1/realtime') {
  const ws = new EventEmitter()
  ws.url = () => 'wss://localhost:4810' + path
  page.emit('websocket', ws)
  return (kind, payload) => ws.emit('framereceived', { payload: JSON.stringify({ kind, payload }) })
}

test('match the posted ID even when a TEXT frame beats HTTP and DM follows it', async () => {
  const page = new EventEmitter()
  watchDelivery(page)
  const emit = socket(page)
  const text = measureDelivery(page, 'text', 'room', async () => {
    emit('message.created', { channel_id: 'room', message_id: 'other' })
    emit('message.created', { channel_id: 'room', message_id: 'post-id' })
    return { id: 'post-id', readbackMs: 120 }
  })
  const dm = measureDelivery(page, 'dm', 'pair', async () => {
    setImmediate(() => emit('direct_message.message_created', { direct_message_id: 'pair', message_id: 'dm-id' }))
    return { id: 'dm-id', readbackMs: 30 }
  })
  const results = await Promise.all([text, dm])
  assert.deepEqual(results.map(r => r.readbackMs), [120, 30])
  for (const result of results) {
    assert.deepEqual(Object.keys(result).sort(), ['readbackMs', 'wsMs'])
    assert.ok(Number.isInteger(result.wsMs) && result.wsMs >= 0)
  }
})

test('HTTP success alone, public socket, wrong pair, event or ID cannot prove delivery', async () => {
  const page = new EventEmitter()
  watchDelivery(page)
  const emit = socket(page)
  const other = socket(page, '/api/v1/public/realtime')
  const payload = { direct_message_id: 'pair', message_id: 'dm-id' }
  const created = 'direct_message.message_created'
  await assert.rejects(measureDelivery(page, 'dm', 'pair', async () => {
    other(created, payload)
    emit(created, { ...payload, direct_message_id: 'other' })
    emit(created, { ...payload, message_id: 'other' })
    emit('direct_message.message_updated', payload)
    return { id: 'dm-id', readbackMs: 30 }
  }, 15), /^Error: delivery-dm-timeout$/)
})
