import { afterEach, expect, it, vi } from 'vitest'
import { defaultAdmission } from './defaults'
import { releaseVoiceLease } from '../admission_client'

afterEach(() => vi.restoreAllMocks())

it.each(['', 'PA_', 'PA_a b', 'PA_a\n', 'P_wrong', 'PA_' + 'a'.repeat(65), 'PA_valid'])(
  'skips invalid identifiers and recovery intent cancellations (%#)', async sid => {
    const request = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(new Headers(init?.headers).has('X-Voice-Leave-Participant')).toBe(false)
      return new Response(null, { status: 204 })
    })
    await releaseVoiceLease('lease', request, sid === 'PA_valid' ? 'channel' : undefined, sid)
    expect(request).toHaveBeenCalledOnce()
  },
)

it('sends the recovery intent and exact cancellation channel', async () => {
  const requests: RequestInit[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    requests.push(init ?? {})
    return requests.length === 1
      ? new Response(JSON.stringify({id:'intent',channel_id:'channel',transferred:false}), {status:201})
      : new Response(null, {status:204})
  })
  await defaultAdmission.acquire('channel', false, 'f3922c50-8933-4fc1-8bac-4cd53247ee3c')
  await releaseVoiceLease('f3922c50-8933-4fc1-8bac-4cd53247ee3c', undefined, 'channel')
  expect(new Headers(requests[0].headers).get('X-Voice-Recovery-Intent')).toBe('f3922c50-8933-4fc1-8bac-4cd53247ee3c')
  expect(new Headers(requests[1].headers).get('X-Voice-Recovery-Channel')).toBe('channel')
  expect(JSON.parse(String(requests[0].body)).transfer).toBe(false)
})
