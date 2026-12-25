import { describe, expect, it } from 'vitest'

import { useVerificationHandshake } from './verification_handshake'

// Issue #963 U09 B, Web profile boundary follow-up — the handshake record's owner contract: only
// the profile-origin opening's warmed directory lookup is recorded, a wiring without a promise
// tracks nothing, and the settle clears the record only for the very account it names — a replaced
// lookup's late settle never touches a newer record and a superseded observation never resurrects
// one after a later opening cleared it. The record names no identity: the verified user id stays
// the directory owner's alone, so the roster, tree and card openings record nothing and keep their
// accepted refusal-until-reopen contract.
function deferred(): { done: Promise<void>; settle: () => void } {
  let settle!: () => void
  const done = new Promise<void>((resolve) => { settle = resolve })
  return { done, settle }
}

async function flushed(): Promise<void> { await new Promise((resolve) => setTimeout(resolve, 0)) }

describe('cold-directory handshake record', () => {
  it('records the profile-origin account while its lookup is in flight and clears on the owner settle', async () => {
    const handshake = useVerificationHandshake()
    const lookup = deferred()
    handshake.begin('qa-target', lookup.done)
    expect(handshake.pendingFor.value).toBe('qa-target')
    lookup.settle()
    await flushed()
    expect(handshake.pendingFor.value).toBeNull()
  })

  it('records nothing for the roster, tree and card openings and for a wiring without a lookup promise', async () => {
    const handshake = useVerificationHandshake()
    const lookup = deferred()
    handshake.begin(null, lookup.done)
    expect(handshake.pendingFor.value).toBeNull()
    lookup.settle()
    await flushed()
    expect(handshake.pendingFor.value).toBeNull()
    handshake.begin('qa-target', undefined)
    expect(handshake.pendingFor.value).toBeNull()
  })

  it('lets a replaced lookup supersede the record and its late settle never clear the newer one', async () => {
    const handshake = useVerificationHandshake()
    const first = deferred(), second = deferred()
    handshake.begin('qa-target', first.done)
    handshake.begin('qa-neighbor', second.done)
    expect(handshake.pendingFor.value).toBe('qa-neighbor')
    first.settle()
    await flushed()
    expect(handshake.pendingFor.value).toBe('qa-neighbor')
    second.settle()
    await flushed()
    expect(handshake.pendingFor.value).toBeNull()
  })

  it('keeps a later non-profile opening clear inert against the superseded lookup late settle', async () => {
    const handshake = useVerificationHandshake()
    const lookup = deferred()
    handshake.begin('qa-target', lookup.done)
    handshake.begin(null, undefined)
    expect(handshake.pendingFor.value).toBeNull()
    lookup.settle()
    await flushed()
    expect(handshake.pendingFor.value).toBeNull()
  })
})