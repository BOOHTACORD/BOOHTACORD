import { expect, it, vi } from 'vitest'
import { loadCurrentSession } from './current_session'

it('forwards cancellation to the session request', async () => {
  const controller = new AbortController()
  const request = vi.fn().mockResolvedValue(new Response(null, { status: 401 }))
  await expect(loadCurrentSession(request, controller.signal)).resolves.toBeNull()
  const forwarded = request.mock.calls[0][1].signal as AbortSignal
  expect(forwarded).toBeInstanceOf(AbortSignal)
  // A completed request removes its forwarding listener; verify cancellation
  // while an actual request is still pending instead.
  const active = vi.fn((_url, init) => new Promise<Response>((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })
  }))
  const pending = loadCurrentSession(active, controller.signal).catch(error => error)
  await vi.waitFor(() => expect(active).toHaveBeenCalledOnce())
  controller.abort()
  expect((await pending).name).toBe('AbortError')
})
