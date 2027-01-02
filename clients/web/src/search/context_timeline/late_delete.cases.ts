import { expect, it, vi } from 'vitest'
import { createSearchContextController } from '../search_context_controller'
import { createPinia, setActivePinia } from 'pinia'
import { bindContextHints, useContextHints } from './hints'
import type { RealtimeEvent } from '../../realtime/realtime_client'

const row = (id: string, revision = 1) => ({
  id, revision, deleted: false, body: 'synthetic', attachments: ['file'], mentionUserIds: ['member'],
})
function heldPage() {
  let resolve!: (value: { messages: ReturnType<typeof row>[]; nextCursor?: string }) => void
  const promise = new Promise<Parameters<typeof resolve>[0]>(finish => { resolve = finish })
  return { promise, resolve }
}
const removed = { deleted: true, body: '', attachments: [], mentionUserIds: [] }
for (const kind of ['CHANNEL', 'DIRECT_MESSAGE'] as const) {
  for (const direction of ['older', 'newer'] as const) {
    it.each(['before', 'after'])(`${kind} ${direction} hides a row deleted %s page arrival`, async order => {
      setActivePinia(createPinia())
      const page = heldPage()
      const fetch = vi.fn().mockReturnValueOnce(page.promise)
        .mockResolvedValueOnce({ messages: [row('B', 5), row('C')] })
      const context = createSearchContextController(async () => ({ messages: [row('A')], nextCursor: 'first' }),
        { [direction]: fetch })
      const hints = useContextHints()
      bindContextHints(hints, { kind, conversationId: 'own', messageId: 'A' }, context)
      const event: RealtimeEvent = {
        eventId: 'delete', occurredAt: '2027-01-01T00:00:00Z',
        kind: kind === 'CHANNEL' ? 'message.deleted' : 'direct_message.message_deleted',
        payload: { direct_message_id: 'own', channel_id: 'own', message_id: 'B' },
      }
      await context.open('A')
      const load = direction === 'older' ? context.loadOlder : context.loadNewer
      const request = load()
      if (order === 'before') await hints.apply(event)
      page.resolve({ messages: [row('B')], nextCursor: 'second' })
      await request
      if (order === 'after') await hints.apply(event)
      expect(context.messages.value.find(item => item.id === 'B')).toMatchObject(removed)
      await hints.apply(event)
      await load()
      expect(fetch.mock.calls.map(args => args[0])).toEqual([direction === 'older' ? 'first' : 'A', 'second'])
      expect(context.messages.value.map(item => item.id)).toEqual(direction === 'older' ? ['A', 'B', 'C'] : ['C', 'B', 'A'])
      expect(context.messages.value.find(item => item.id === 'B')).toMatchObject(removed)
    })
  }
}

it('guards non-anchor rows in the first page and releases pending deletes for a new context', async () => {
  const opening = heldPage(), older = heldPage()
  const load = vi.fn().mockReturnValueOnce(opening.promise).mockResolvedValueOnce({ messages: [row('D'), row('B')] })
  const context = createSearchContextController(load, { older: () => older.promise })
  const request = context.open('A')
  await context.refreshMessage('B', true)
  opening.resolve({ messages: [row('A'), row('B')], nextCursor: 'first' })
  await request
  expect(context.messages.value[1]).toMatchObject(removed)
  const pending = context.loadOlder()
  await context.refreshMessage('C', true)
  await context.open('D')
  older.resolve({ messages: [row('C')] })
  await pending
  expect(context.messages.value).toEqual([row('D'), row('B')])
})

it('revalidates a page edited before arrival without reading unrelated messages', async () => {
  const page = heldPage()
  const older = vi.fn().mockReturnValueOnce(page.promise).mockResolvedValueOnce({ messages: [row('B', 4)] })
  const context = createSearchContextController(async () => ({ messages: [row('A')], nextCursor: 'first' }), { older })
  await context.open('A')
  const request = context.loadOlder()
  await context.refreshMessage('B')
  page.resolve({ messages: [row('B')] })
  await request
  expect(context.messages.value[1]).toEqual(row('B', 4))
  expect(older).toHaveBeenCalledTimes(2)
})

it('rejects a page on pending hint overflow and lets the user retry from the same cursor', async () => {
  const page = heldPage()
  const older = vi.fn().mockReturnValueOnce(page.promise).mockResolvedValueOnce({ messages: [row('safe')] })
  const context = createSearchContextController(async () => ({ messages: [row('A')], nextCursor: 'before' }), { older })
  await context.open('A')
  const request = context.loadOlder()
  for (let i = 0; i < 1024; i++) await context.refreshMessage(String(i), true)
  page.resolve({ messages: [row('0')] })
  await request
  expect(context.messages.value).toEqual([row('A')])
  expect(context.pagingError.value).not.toBe('')
  await context.loadOlder()
  expect(context.messages.value).toEqual([row('A'), row('safe')])
})
