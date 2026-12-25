import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { rosterKickScopeCurrent, useRosterKickAttemptFence, type RosterKickAttempt, type RosterKickLiveScope } from './kick_attempt_fence'
import type { KickRecheckState } from '../member_popover_kick'
import type { CommandFailureFeedback } from '../../request_feedback'

const rejected: CommandFailureFeedback = { message: 'Сервис временно не отвечает.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: false }
const conflict: CommandFailureFeedback = { message: 'Данные изменились.', kind: 'rejected', retryable: true, blocked: false, requiresRecheck: true }

function scope(overrides: Partial<RosterKickLiveScope> = {}): RosterKickLiveScope {
  return { actor: 'qa-self', role: 'ADMINISTRATOR', channel: 'qa-voice', account: 'qa-member', session: 'qa-session-1', ...overrides }
}
function attempt(overrides: Partial<RosterKickAttempt> = {}): RosterKickAttempt {
  return { account: 'qa-member', name: 'member', session: 'qa-session-1', channel: 'qa-voice', actor: 'qa-self', role: 'ADMINISTRATOR', ...overrides }
}

describe('roster kick attempt fence scope', () => {
  it('compares every captured identity axis against the live roster', () => {
    expect(rosterKickScopeCurrent(attempt(), scope())).toBe(true)
    expect(rosterKickScopeCurrent(attempt(), scope({ session: 'qa-session-9' }))).toBe(false)
    expect(rosterKickScopeCurrent(attempt(), scope({ channel: 'qa-voice-2' }))).toBe(false)
    expect(rosterKickScopeCurrent(attempt(), scope({ actor: 'qa-other' }))).toBe(false)
    expect(rosterKickScopeCurrent(attempt(), scope({ account: null, session: null }))).toBe(false)
  })

  it('treats the live actor role as a command gate, not an identity axis', () => {
    expect(rosterKickScopeCurrent(attempt(), scope({ role: 'MEMBER' }))).toBe(true)
  })
})

describe('roster kick attempt fence composition', () => {
  function harness() {
    const live = ref(scope())
    const failure = ref<CommandFailureFeedback | null>(null), blocked = ref(false), pending = ref(false)
    const status = ref<string | null>(null), recheck = ref<KickRecheckState | null>(null), gate = ref(true)
    const released = vi.fn(), run = vi.fn(async () => undefined), check = vi.fn(async () => undefined)
    const fence = useRosterKickAttemptFence({ live: () => live.value, failure, blocked, pending, status, recheck, gateVisible: gate, release: released, run, check })
    return { live, failure, blocked, pending, status, recheck, gate, released, run, check, fence }
  }

  it('captures the exactly scoped attempt and exposes its name as the feedback identity', () => {
    const { fence } = harness()
    fence.dispatch('qa-member', 'member')
    expect(fence.name.value).toBe('member')
    expect(fence.feedbackVisible.value).toBe(false)
  })

  it('falls back to the roster placeholder when the row carries no name', () => {
    const { fence } = harness()
    fence.dispatch('qa-member', undefined)
    expect(fence.name.value).toBe('Участник')
  })

  it('refuses a dispatch whose captured role changed in the settle gap', async () => {
    const { live, run, fence } = harness()
    fence.dispatch('qa-member', 'member')
    live.value = scope({ role: 'MEMBER' })
    await nextTick()
    expect(run).not.toHaveBeenCalled()
    expect(fence.name.value).toBeNull()
  })

  it('refuses a dispatch whose captured session was replaced in the settle gap', async () => {
    const { live, run, fence } = harness()
    fence.dispatch('qa-member', 'member')
    live.value = scope({ session: 'qa-session-9' })
    await nextTick()
    expect(run).not.toHaveBeenCalled()
    expect(fence.name.value).toBeNull()
  })

  it('voids a settled attempt the moment its session, room, target or actor drifts', async () => {
    const { live, failure, blocked, released, fence } = harness()
    fence.dispatch('qa-member', 'member')
    await nextTick()
    failure.value = rejected
    blocked.value = true
    live.value = scope({ session: 'qa-session-9' })
    await nextTick()
    expect(fence.name.value).toBeNull()
    expect(failure.value).toBeNull()
    expect(blocked.value).toBe(false)
    expect(released).toHaveBeenCalled()
  })

  it('guards retry and recheck: a current scope delegates, a drifted scope voids instead of acting', async () => {
    const { live, failure, run, check, fence } = harness()
    fence.dispatch('qa-member', 'member')
    await nextTick()
    run.mockClear()
    failure.value = rejected
    fence.run()
    expect(run).toHaveBeenCalledTimes(1)
    live.value = scope({ channel: 'qa-voice-2' })
    fence.check()
    expect(check).not.toHaveBeenCalled()
    expect(failure.value).toBeNull()
    expect(fence.name.value).toBeNull()
  })

  it('keeps the feedback gates ANDed with the live command gate', () => {
    const { failure, recheck, gate, fence } = harness()
    failure.value = conflict
    expect(fence.checkVisible.value).toBe(true)
    expect(fence.retryVisible.value).toBe(false)
    gate.value = false
    expect(fence.checkVisible.value).toBe(false)
    expect(fence.retryVisible.value).toBe(false)
    gate.value = true
    recheck.value = 'present'
    expect(fence.checkVisible.value).toBe(false)
    expect(fence.retryVisible.value).toBe(true)
  })
})