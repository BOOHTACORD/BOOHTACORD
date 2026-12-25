import { describe, expect, it } from 'vitest'

import { createPendingProofFence } from './voice_close_proof_fence'
import type { ClosureInspection } from './voice_closure/outcome'

const inspection = (phase: ClosureInspection['phase']): ClosureInspection => ({
  phase, admissionClosed: phase !== 'open', pendingRevocations: phase === 'finalized' ? 0 : 1,
  roomEmpty: null, checkedAt: '2026-12-25T00:00:00.000Z',
})

// Issue #965 U18 B packet-2 follow-up (identity fence): the pending-proof retirement is fenced by
// the displayed channel and the account identity the measurement was made under — no stale proof
// crosses a room switch, an account switch or a late response, and only a finalized measurement of
// the current context retires the proof while the phase is pending.
describe('voice close pending proof fence', () => {
  const fence = (accountId: string | undefined = 'account-1') =>
    createPendingProofFence(() => true, () => 'voice-a', () => accountId)

  it('retires the proof only for a finalized measurement of the same channel and account', () => {
    const proof = fence()
    expect(proof.superseded.value).toBe(false)
    proof.onMeasured({ accountId: 'account-1', channelId: 'voice-a', inspection: inspection('revoke_pending') })
    expect(proof.superseded.value).toBe(false)
    proof.onMeasured({ accountId: 'account-1', channelId: 'voice-a', inspection: inspection('finalized') })
    expect(proof.superseded.value).toBe(true)
  })

  it('never lets another account, another channel or a cleared measurement retire the proof', () => {
    const proof = fence()
    proof.onMeasured({ accountId: 'account-2', channelId: 'voice-a', inspection: inspection('finalized') })
    expect(proof.superseded.value).toBe(false)
    proof.onMeasured({ accountId: 'account-1', channelId: 'voice-b', inspection: inspection('finalized') })
    expect(proof.superseded.value).toBe(false)
    proof.onMeasured({ accountId: 'account-1', channelId: 'voice-a', inspection: inspection('finalized') })
    expect(proof.superseded.value).toBe(true)
    proof.onMeasured(null)
    expect(proof.superseded.value).toBe(false)
  })

  it('keeps the proof outside the pending phase and reconciles an account-less context with itself', () => {
    const settled = createPendingProofFence(() => false, () => 'voice-a', () => 'account-1')
    settled.onMeasured({ accountId: 'account-1', channelId: 'voice-a', inspection: inspection('finalized') })
    expect(settled.superseded.value).toBe(false)
    const anonymous = createPendingProofFence(() => true, () => 'voice-a', () => undefined)
    anonymous.onMeasured({ channelId: 'voice-a', inspection: inspection('finalized') })
    expect(anonymous.superseded.value).toBe(true)
  })
})