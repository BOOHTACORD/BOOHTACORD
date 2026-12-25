import { computed, onBeforeUnmount, ref } from 'vue'
import { useMemberKickCommand } from '../member_popover_kick'
import { useRosterKickAttemptFence } from './kick_attempt_fence'
import type { ParticipantMenuTargetRef } from '../participant_menu/menu_surface'
import type { VoiceVolumeParticipant } from '../../voice/voice_volume_controls'

/** The roster composition's destructive-command leaf (issue #963 U09 B): it owns the kicked-row
 * attempt state and wires the existing #956 kick owner together with the attempt fence — the
 * confirmation, pending dedup, cancel, retry/recheck and stale isolation all stay with those two
 * owners; nothing is re-implemented here. Split from use_roster_participant_menu.ts for the
 * 120-line bound: the menu composition keeps the opening state and command delegation. */
export interface RosterKickAttemptDeps {
  /** The live roster row for an account, the one source of the attempt's session scope. */
  liveRow: (accountID: string | null | undefined) => VoiceVolumeParticipant | null
  accountID: () => string | undefined
  role: () => 'MEMBER' | 'ADMINISTRATOR'
  activeChannelID: () => string | null
  modal: () => boolean
  /** The row's live trigger element, falling back to the last menu initiator. */
  initiatorFor: (accountID: string) => HTMLElement | null
}

export function useRosterKickAttempt(deps: RosterKickAttemptDeps) {
  const kickTargetAccount = ref<string | null>(null), kickStatus = ref<string | null>(null)
  const kickPanel = ref<HTMLElement | null>(null), kickAction = ref<HTMLElement | null>(null), kickRetry = ref<HTMLElement | null>(null), kickCheck = ref<HTMLElement | null>(null)

  // The attempt scope is the kicked row itself, never the mutable menu selection: opening another
  // row's menu can neither void a held attempt nor rebind its retry to the wrong session.
  function kickSession(): string | null { return deps.liveRow(kickTargetAccount.value)?.id ?? null }
  const kickControlsVisible = computed(() => deps.role() === 'ADMINISTRATOR' && Boolean(deps.activeChannelID()) && Boolean(deps.liveRow(kickTargetAccount.value)))
  const kick = useMemberKickCommand({
    memberID: () => kickTargetAccount.value ?? '',
    context: () => ({ account: deps.accountID(), channel: deps.activeChannelID(), session: kickSession() }),
    visible: () => kickControlsVisible.value,
    status: kickStatus, panel: kickPanel, action: kickAction, retry: kickRetry, check: kickCheck, modal: deps.modal, targetLabel: () => fence.name.value,
  })
  const liveScope = () => { const row = deps.liveRow(kickTargetAccount.value); return { actor: deps.accountID(), role: deps.role(), channel: deps.activeChannelID(), account: row?.accountId ?? null, session: row?.id ?? null } }
  const fence = useRosterKickAttemptFence({ live: liveScope, failure: kick.failure, blocked: kick.blocked, pending: kick.pending, status: kickStatus, recheck: kick.recheck, gateVisible: kickControlsVisible, release: () => { kickTargetAccount.value = null }, run: () => kick.run(), check: () => kick.checkState() })

  /** The destructive command delegates to the existing #956 kick owner: it keeps the confirmation —
   * now naming the fence's exactly captured target through the owner's optional label — the pending
   * dedup, the cancel, the retry/recheck and the stale isolation, and refuses a drifted dispatch. */
  function kickFromMenu(target: ParticipantMenuTargetRef): void {
    kickTargetAccount.value = target.accountID
    kickAction.value = deps.initiatorFor(target.accountID)
    fence.dispatch(target.accountID, deps.liveRow(target.accountID)?.name)
  }

  onBeforeUnmount(() => kick.dispose())

  return {
    kickFromMenu, kickPanel, kickRetry, kickCheck, kickStatus, kickPending: kick.pending, kickFailure: kick.failure, kickRecheck: kick.recheck,
    kickCheckVisible: fence.checkVisible, kickRetryVisible: fence.retryVisible, feedbackVisible: fence.feedbackVisible, kickAttemptName: fence.name, runKick: fence.run, checkKickState: fence.check,
  }
}