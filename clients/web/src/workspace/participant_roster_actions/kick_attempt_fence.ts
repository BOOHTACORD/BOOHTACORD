// The roster-side identity and staleness fence for roster kick attempts (issue #963 packet 3
// follow-up). The #956 kick owner re-captures live context at every action, so the roster
// composition needs the exactly captured attempt scope — target, session, room, actor and display
// name — to attribute the feedback block to one participant, and to refuse any dispatch, retry or
// recheck whose captured scope no longer matches the live roster. A replaced session, a departed
// target, a moved room or a changed actor voids the attempt, so a settled rejection never keeps a
// retry bound to a session that no longer exists and pending/error feedback stays scoped to the
// correct participant. It mints no owner, no store and no second API path.
import { computed, nextTick, ref, watch, type ComputedRef, type Ref } from 'vue'
import { kickCheckVisible as checkControlVisible, kickRetryVisible as retryControlVisible, type KickRecheckState } from '../member_popover_kick'
import type { CommandFailureFeedback } from '../../request_feedback'

export type RosterKickRole = 'MEMBER' | 'ADMINISTRATOR'

/** The exactly captured attempt scope: the permanent identity (account, display name) plus the
 * session, room and actor axes that a later replacement must never rebind the attempt onto. */
export interface RosterKickAttempt {
  account: string
  name: string
  session: string | null
  channel: string | null
  actor: string | undefined
  role: RosterKickRole
}

/** The live roster scope the captured attempt is compared against at every boundary. */
export interface RosterKickLiveScope {
  actor: string | undefined
  role: RosterKickRole
  channel: string | null
  account: string | null
  session: string | null
}

/** True only while every captured identity axis still matches the live roster. The live actor role
 * is not an identity axis here: revoking it withdraws the live command (the owner's visible gate
 * refuses), but it never voids an attempt scoped to its own target row. */
export function rosterKickScopeCurrent(attempt: RosterKickAttempt, live: RosterKickLiveScope): boolean {
  return attempt.actor === live.actor && attempt.channel === live.channel &&
    attempt.account === live.account && attempt.session === live.session
}

export interface RosterKickAttemptFenceOptions {
  live: () => RosterKickLiveScope
  failure: Ref<CommandFailureFeedback | null>
  blocked: Ref<boolean>
  pending: Ref<boolean>
  status: Ref<string | null>
  recheck: Ref<KickRecheckState | null>
  gateVisible: Ref<boolean>
  /** Releases the owner's target binding, so a voided attempt leaves no session behind. */
  release: () => void
  run: () => Promise<void>
  check: () => Promise<void>
}

export interface RosterKickAttemptFence {
  /** The captured display name — the feedback block's participant identity. */
  name: ComputedRef<string | null>
  feedbackVisible: ComputedRef<boolean>
  checkVisible: ComputedRef<boolean>
  retryVisible: ComputedRef<boolean>
  /** Captures the attempt and dispatches it after the owner's and the fence's watchers settle: a
   * dispatch whose captured actor/role/room/target/session changed in that gap is refused before
   * the confirmation and leaves no binding behind. */
  dispatch: (account: string, rowName: string | undefined) => void
  run: () => void
  check: () => void
  invalidate: () => void
}

export function useRosterKickAttemptFence(options: RosterKickAttemptFenceOptions): RosterKickAttemptFence {
  const attempt = ref<RosterKickAttempt | null>(null)
  const name = computed(() => attempt.value?.name ?? null)

  function invalidate(): void {
    attempt.value = null
    options.failure.value = null
    options.blocked.value = false
    options.release()
  }

  // A replaced session, a departed target, a moved room or a changed actor voids the captured
  // attempt the moment it drifts; the role is deliberately not a voiding axis.
  watch(options.live, (live) => {
    const captured = attempt.value
    if (captured && !rosterKickScopeCurrent(captured, live)) invalidate()
  })

  function capture(account: string, rowName: string | undefined): void {
    const live = options.live()
    attempt.value = { account, name: rowName || 'Участник', session: live.session, channel: live.channel, actor: live.actor, role: live.role }
  }

  function dispatch(account: string, rowName: string | undefined): void {
    capture(account, rowName)
    void nextTick().then(() => {
      const captured = attempt.value, live = options.live()
      if (captured === null || captured.role !== live.role || !rosterKickScopeCurrent(captured, live)) { invalidate(); return }
      void options.run()
    })
  }

  function guard(action: () => void): void {
    const captured = attempt.value
    if (!captured || !rosterKickScopeCurrent(captured, options.live())) { invalidate(); return }
    action()
  }

  const feedbackVisible = computed(() => options.pending.value || Boolean(options.status.value) || Boolean(options.failure.value) || options.recheck.value !== null)
  const checkVisible = computed(() => options.gateVisible.value && checkControlVisible(options.failure.value, options.recheck.value))
  const retryVisible = computed(() => options.gateVisible.value && retryControlVisible(options.failure.value, options.recheck.value))

  return { name, feedbackVisible, checkVisible, retryVisible, dispatch, run: () => guard(() => { void options.run() }), check: () => guard(() => { void options.check() }), invalidate }
}