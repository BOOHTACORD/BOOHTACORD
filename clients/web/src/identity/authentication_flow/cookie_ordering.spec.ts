import { expect, it, vi } from 'vitest'
import { login } from '../auth_client'
import { loadCurrentSession } from '../current_session'
import { logout } from '../logout_client'
import { revokeOwnSession } from '../own_sessions/client'

const input = { login: 'synthetic', password: 'synthetic-password' }
const account = '00000000-0000-4000-8000-000000000001'
const handle = '00000000-0000-4000-8000-000000000002'
function response() { let resolve!: (value: Response) => void; const promise = new Promise<Response>(done => { resolve = done }); return { promise, resolve } }

it.each(['restore', 'logout', 'revoke'])('waits for an older %s cookie response before starting another login', async kind => {
  const old = response(), request = vi.fn(() => old.promise)
  const previous = kind === 'restore' ? loadCurrentSession(request) : kind === 'logout' ? logout(request) : revokeOwnSession(account, handle, request)
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce())
  const nextRequest = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
  const next = login(input, nextRequest)
  await Promise.resolve(); await Promise.resolve()
  const beganTooEarly = nextRequest.mock.calls.length !== 0
  old.resolve(kind === 'restore' ? new Response(JSON.stringify({ authenticated: false })) : new Response(null, { status: 204 }))
  await Promise.all([previous, next])
  expect(beganTooEarly).toBe(false)
  expect(nextRequest).toHaveBeenCalledOnce()
})

it('does not send a queued session read after its owner cancelled it', async () => {
  const old = response(), previous = logout(vi.fn(() => old.promise))
  const owner = new AbortController(), request = vi.fn().mockResolvedValue(new Response(null, { status: 401 }))
  const next = loadCurrentSession(request, owner.signal).catch(error => error)
  owner.abort()
  old.resolve(new Response(null, { status: 204 }))
  await previous
  expect((await next).name).toBe('AbortError')
  expect(request).not.toHaveBeenCalled()
})
