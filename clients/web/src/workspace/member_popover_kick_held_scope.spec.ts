import { ref } from 'vue'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMemberKickCommand } from './member_popover_kick'

// The held kick's transport: the boundary never settles during the attempt, so the test owns the
// settlement moment. The resolver stays a content-free handle — never a URL, id or token.
const heldKick = vi.hoisted(() => ({ calls: 0, resolve: null as null | ((result: { revoked_leases: number }) => void) }))

vi.mock('../identity/admin_directory_client', () => ({
  kickVoiceParticipant: () => { heldKick.calls += 1; return new Promise<{ revoked_leases: number }>((resolve) => { heldKick.resolve = resolve }) },
}))

// Issue #963 packet 15: the live roster rebuilds its participant cards on every benign voice
// refresh (speaking, track and metadata events), replacing the array the context getter tracks
// while every attempt axis stays value-identical. A held attempt survives that rebuild — only a
// genuine account/room/session change voids it — so the pending fence keeps blocking the command
// and the attempt's own settlement still lands.
describe('member kick held-attempt scope watch', () => {
  interface RosterRow { accountId: string; session: string }

  beforeAll(() => {
    ;(globalThis as unknown as { window: { confirm: (message: string) => boolean } }).window = { confirm: () => true }
  })

  beforeEach(() => { heldKick.calls = 0; heldKick.resolve = null })

  function harness() {
    const rows = ref<RosterRow[]>([{ accountId: 'qa-member', session: 'qa-session-1' }])
    const status = ref<string | null>(null)
    const kick = useMemberKickCommand({
      memberID: () => 'qa-member',
      context: () => ({ account: 'qa-self', channel: 'qa-voice', session: rows.value.find((row) => row.accountId === 'qa-member')?.session ?? null }),
      visible: () => true,
      status,
      panel: ref<HTMLElement | null>(null), action: ref<HTMLElement | null>(null), retry: ref<HTMLElement | null>(null), check: ref<HTMLElement | null>(null),
      modal: () => false,
    })
    return { rows, status, kick }
  }

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('keeps a held attempt and its same-scope settlement across an identity-only roster rebuild', async () => {
    const { rows, status, kick } = harness()
    void kick.run()
    await flush()
    expect(kick.pending.value).toBe(true)
    expect(heldKick.calls).toBe(1)
    // The roster rebuilds with identical scope values — the real refresh path replaces the card
    // array while the attempt's account, room and session all stay the same.
    rows.value = rows.value.map((row) => ({ ...row }))
    await flush()
    expect(kick.pending.value).toBe(true)
    expect(heldKick.calls).toBe(1)
    heldKick.resolve?.({ revoked_leases: 1 })
    await flush()
    expect(kick.pending.value).toBe(false)
    expect(status.value).toBe('Доступ участника к голосовому каналу отозван.')
    kick.dispose()
  })

  it('still voids the attempt when the captured session value genuinely changes', async () => {
    const { rows, status, kick } = harness()
    void kick.run()
    await flush()
    expect(kick.pending.value).toBe(true)
    rows.value = [{ accountId: 'qa-member', session: 'qa-session-9' }]
    await flush()
    // A genuine session replacement still voids the in-flight attempt.
    expect(kick.pending.value).toBe(false)
    heldKick.resolve?.({ revoked_leases: 1 })
    await flush()
    // The late same-scope result never lands on the replaced session.
    expect(status.value).toBe(null)
    kick.dispose()
  })
})