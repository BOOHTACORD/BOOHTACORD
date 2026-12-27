import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { telemetrySession } from '../telemetry/action_scope/session'
import { useDirectMessageCandidateStore } from './direct_message_candidate_store'

describe('direct-message candidate store', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('replaces the first page and appends only the next cursor page', async () => {
    const store = useDirectMessageCandidateStore()
    const request = async (input: string) => input.includes('after=user-2')
      ? new Response(JSON.stringify({ candidates: [{ id: 'user-3', display_name: 'Илья' }] }))
      : new Response(JSON.stringify({ candidates: [{ id: 'user-2', display_name: 'Лера' }], next_after: 'user-2' }))

    await store.refresh(request)
    await store.loadNext(request)

    expect(store.candidates).toEqual([{ id: 'user-2', displayName: 'Лера' }, { id: 'user-3', displayName: 'Илья' }])
    expect(store.nextAfter).toBeUndefined()
  })

  it('returns the opened pair identifier', async () => {
    const store = useDirectMessageCandidateStore()
    const request = async () => new Response(JSON.stringify({ id: 'dm-1', participant_one_id: 'user-1', participant_two_id: 'user-2', created_at: '2026-09-18T10:00:00Z' }))

    await expect(store.open('user-2', request)).resolves.toBe('dm-1')
    expect(store.opening).toBe(false)
    expect(store.error).toBeNull()
  })

  it.each(['first', 'second'])('preserves the latest participant choice (%s) during POST', async latest => {
    const store = useDirectMessageCandidateStore()
    const calls: string[] = []
    let release!: () => void
    const waiting = new Promise<void>(resolve => { release = resolve })
    const request = async (_: string, init: RequestInit) => {
      const id = JSON.parse(String(init.body)).participant_id
      calls.push(id)
      await waiting
      return Response.json({
        id: 'dm-' + id, participant_one_id: 'me', participant_two_id: id, created_at: '2026-09-18T10:00:00Z',
      })
    }
    const first = store.open('first', request)
    const middle = store.open('discarded', request)
    const last = store.open(latest, request)
    expect(store.opening).toBe(true)
    expect(calls).toEqual(['first'])
    release()
    expect(await Promise.all([first, middle, last])).toEqual([null, null, 'dm-' + latest])
    expect(calls).toEqual(latest === 'first' ? ['first'] : ['first', 'second'])
    expect(store.error).toBeNull()
    expect(store.opening).toBe(false)
  })

  it('does not open a queued pair after leaving the view or leak the previous error', async () => {
    const store = useDirectMessageCandidateStore()
    let current = true
    let requests = 0
    const request = async () => {
      requests++
      return new Response(null, { status: 503 })
    }
    const first = store.open('first', request)
    const second = store.open('second', request, () => current)
    current = false
    expect(await Promise.all([first, second])).toEqual([null, null])
    expect(requests).toBe(1)
    expect(store.opening).toBe(false)
    expect(store.error).toBeNull()
  })

  it('does not cross a session reset with a pending pair or queued POST', async () => {
    const store = useDirectMessageCandidateStore()
    let requests = 0
    const request = async () => {
      requests++
      return new Response(null, { status: 503 })
    }
    const first = store.open('first', request)
    const second = store.open('second', request)
    telemetrySession.reset()
    expect(await Promise.all([first, second])).toEqual([null, null])
    expect(requests).toBe(1)
    expect(store.opening).toBe(false)
    expect(store.error).toBeNull()
  })

  it('explains when a listed account became unavailable before opening', async () => {
    const store = useDirectMessageCandidateStore()
    const request = async () => new Response(JSON.stringify({ error: { code: 'NOT_FOUND' } }), { status: 404 })

    await expect(store.open('user-2', request)).resolves.toBeNull()
    expect(store.error).toBe('Участник больше недоступен. Обновите список.')
  })
})
