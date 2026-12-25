import { describe, expect, it, vi } from 'vitest'

import { inspectClosure } from './client'

const payload = { phase: 'revoke_pending', admission_closed: true, pending_revocations: 1, room_empty: null, checked_at: '2026-12-25T00:00:00.000Z' }
const ok = (body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }))
const rejected = (status: number) => vi.fn().mockResolvedValue(new Response(null, { status }))
const thrown = (cause: unknown) => vi.fn().mockRejectedValue(cause)
const named = (name: string) => Object.assign(new Error(name), { name })

// Issue #965 U18 B packet 1: the inspection keeps the same authenticated single GET — URL,
// same-origin credentials, no-store cache, accept header and the caller's abort signal are
// unchanged — but the answer is the typed shared outcome: a validated inspection or one honest
// failure kind. Raw server text and malformed payloads never cross the boundary as messages.
describe('VOICE closure inspection client', () => {
  it('keeps the authenticated single GET and returns the validated inspection', async () => {
    const request = ok({ ...payload, detail: 'sfu_unavailable' })
    const signal = new AbortController().signal
    await expect(inspectClosure('voice-1', signal, request)).resolves.toEqual({
      ok: true,
      inspection: { phase: 'revoke_pending', admissionClosed: true, pendingRevocations: 1, roomEmpty: null, checkedAt: payload.checked_at, detail: 'sfu_unavailable' },
    })
    expect(request).toHaveBeenCalledWith('/api/v1/admin/voice-channels/voice-1/closure', {
      credentials: 'same-origin', cache: 'no-store', signal, headers: { accept: 'application/json' },
    })
  })

  it('maps denials and service failures without raw text or a blind retry after 403', async () => {
    await expect(inspectClosure('voice-1', undefined, rejected(403))).resolves.toEqual({ ok: false, failure: 'denied' })
    await expect(inspectClosure('voice-1', undefined, rejected(401))).resolves.toEqual({ ok: false, failure: 'denied' })
    for (const status of [408, 429, 500, 503, 507]) {
      await expect(inspectClosure('voice-1', undefined, rejected(status))).resolves.toEqual({ ok: false, failure: 'unavailable' })
    }
    await expect(inspectClosure('voice-1', undefined, rejected(404))).resolves.toEqual({ ok: false, failure: 'unconfirmed' })
  })

  it('classifies a lost transport as cancelled, timeout or unreachable', async () => {
    await expect(inspectClosure('voice-1', undefined, thrown(named('AbortError')))).resolves.toEqual({ ok: false, failure: 'cancelled' })
    await expect(inspectClosure('voice-1', undefined, thrown(named('TimeoutError')))).resolves.toEqual({ ok: false, failure: 'timeout' })
    await expect(inspectClosure('voice-1', undefined, thrown(new TypeError('Failed to fetch')))).resolves.toEqual({ ok: false, failure: 'unreachable' })
  })

  it('rejects a server state it cannot confirm as unconfirmed', async () => {
    const malformed = [
      { ...payload, phase: 'bogus' }, { ...payload, pending_revocations: -1 }, { ...payload, room_empty: 'yes' },
      { ...payload, checked_at: 5 }, { ...payload, detail: 'sfu_error' }, { ...payload, admission_closed: 'true' },
    ]
    for (const body of malformed) {
      await expect(inspectClosure('voice-1', undefined, ok(body))).resolves.toEqual({ ok: false, failure: 'unconfirmed' })
    }
    const broken = vi.fn().mockResolvedValue(new Response('{not-json', { status: 200 }))
    await expect(inspectClosure('voice-1', undefined, broken)).resolves.toEqual({ ok: false, failure: 'unconfirmed' })
  })
})