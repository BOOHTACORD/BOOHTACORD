import { nextTick, ref, watch, type Ref } from 'vue'
import { kickVoiceParticipant } from '../identity/admin_directory_client'
import { loadVoiceRosters, type VoiceRoomRoster } from '../voice/voice_roster_client'
import { commandFailureFeedback, type CommandFailureFeedback } from '../request_feedback'
import { focusMemberPopover } from './member_popover_focus'

export interface KickContext { account?: string; channel: string | null; session: string | null }
export type KickRecheckState = 'checking' | 'present' | 'absent' | 'unavailable'

export function sameKickContext(a: KickContext, b: KickContext): boolean {
  return a.account === b.account && a.channel === b.channel && a.session === b.session
}

export function kickRecheckMessage(state: KickRecheckState): string {
  if (state === 'checking') return 'Проверяем состояние голосового канала…'
  if (state === 'present') return 'Участник по-прежнему в голосовом канале.'
  if (state === 'absent') return 'Участник не найден в текущем голосовом канале.'
  return 'Не удалось проверить состояние голосового канала.'
}

export function kickAttemptAllowed(context: KickContext, failure: CommandFailureFeedback | null, recheck: KickRecheckState | null): boolean {
  if (!context.account || !context.channel || !context.session) return false
  return !(failure?.requiresRecheck && recheck !== 'present')
}

// A room the ACL-filtered snapshot did not return is unknown, not proof of absence: only the
// participant list of the room the snapshot returned can prove the target present or absent.
export function kickRosterVerdict(rosters: VoiceRoomRoster[], channel: string | null, target: string): KickRecheckState {
  const room = channel === null ? undefined : rosters.find((entry) => entry.channelId === channel)
  if (!room) return 'unavailable'
  return room.participants.some((participant) => participant.accountId === target) ? 'present' : 'absent'
}

// The recovery controls follow one honest rule on every surface: the state check appears only while
// an unconfirmed or conflicting outcome still awaits proof, and a deliberate retry only for a
// definite non-conflict rejection or a snapshot that proved the target still present. Callers AND
// these with their own visibility gate; the predicates carry no visibility state of their own.
export function kickCheckVisible(failure: CommandFailureFeedback | null, recheck: KickRecheckState | null): boolean {
  if (!failure?.requiresRecheck) return false
  return recheck === null || recheck === 'checking' || recheck === 'unavailable'
}

export function kickRetryVisible(failure: CommandFailureFeedback | null, recheck: KickRecheckState | null): boolean {
  if (!failure) return false
  return (failure.retryable && !failure.requiresRecheck) || recheck === 'present'
}

export interface MemberKickCommandOptions { memberID: () => string; context: () => KickContext; visible: () => boolean; status: Ref<string | null>; panel: Ref<HTMLElement | null>; action: Ref<HTMLElement | null>; retry: Ref<HTMLElement | null>; check: Ref<HTMLElement | null>; targetLabel?: () => string | null; modal: () => boolean }
export interface MemberKickCommand { pending: Ref<boolean>; failure: Ref<CommandFailureFeedback | null>; blocked: Ref<boolean>; recheck: Ref<KickRecheckState | null>; run: () => Promise<void>; checkState: () => Promise<void>; dispose: () => void }

export function useMemberKickCommand(options: MemberKickCommandOptions): MemberKickCommand {
  const pending = ref(false), failure = ref<CommandFailureFeedback | null>(null), blocked = ref(false), recheck = ref<KickRecheckState | null>(null)
  let disposed = false, generation = 0
  function applies(marker: number): boolean { return !disposed && generation === marker }
  function clearAttemptState(): void { pending.value = false; recheck.value = null; options.status.value = null }

  // A changed account/room/session scope voids the in-flight attempt so a late result cannot land on
  // the new actor or room; a changed actor also retires the previous actor's settled failure, while a
  // settled failure in the same scope stays visible as history because every action re-captures the
  // current context and confirms again behind the synchronous gate. The getter returns a fresh context
  // object on every dependency change, so the callback also fires for a value-identical rebuild of the
  // live roster; only a genuine axis change voids the attempt, keeping the pending fence and the
  // attempt's own settlement bound to the very same session.
  watch(() => options.context(), (next, previous) => {
    if (disposed) return
    if (sameKickContext(next, previous)) return
    generation += 1
    clearAttemptState()
    if (previous.account !== next.account) { failure.value = null; blocked.value = false }
  })

  // Focus on a real element is the user's own position — inside the card or deliberately outside it;
  // only focus that fell to the body (a disabled/removed control) is restored, and only when this
  // command owned focus when the attempt started, so a late result never steals intentional focus.
  async function settleFocus(ownedFocus: boolean): Promise<void> {
    await nextTick()
    if (disposed || !options.panel.value) return
    const active = document.activeElement
    if (active && active !== document.body) return
    if (!ownedFocus) return
    if (options.retry.value) options.retry.value.focus()
    else if (options.check.value) options.check.value.focus()
    else if (options.action.value) options.action.value.focus()
    else focusMemberPopover(options.panel.value, options.modal())
  }

  async function run(): Promise<void> {
    if (pending.value || !options.visible()) return
    if (!kickAttemptAllowed(options.context(), failure.value, recheck.value)) return
    // An optional label names the captured target (the roster confirmation, retries included); the no-label default stays byte-identical for every #956 card caller.
    const label = options.targetLabel?.()
    if (!window.confirm(label ? `Отключить участника ${label} от голосового канала?` : 'Отключить участника от голосового канала?')) return
    const target = options.memberID(), captured = options.context()
    const ownedFocus = options.panel.value?.contains(document.activeElement) ?? false
    const marker = ++generation
    pending.value = true; failure.value = null; recheck.value = null; options.status.value = null
    try {
      const result = await kickVoiceParticipant(target)
      if (!applies(marker) || !sameKickContext(captured, options.context())) return
      options.status.value = result.revoked_leases ? 'Подключение отозвано.' : 'Активное голосовое подключение не найдено.'
    } catch (cause) {
      if (!applies(marker) || !sameKickContext(captured, options.context())) return
      const classified = commandFailureFeedback(cause, 'Не удалось отключить участника.')
      failure.value = classified
      if (classified.blocked) blocked.value = true
    } finally {
      if (applies(marker)) pending.value = false
    }
    if (applies(marker)) await settleFocus(ownedFocus)
  }

  // The recheck reads the existing authoritative server-side roster snapshot (logical lease state
  // only, never a physical-disconnect claim); it mutates nothing, and a deliberate retry stays
  // available only after the snapshot proves the current target still present in the captured room.
  async function checkState(): Promise<void> {
    if (pending.value || disposed || !options.visible()) return
    const classified = failure.value
    if (!classified || !classified.requiresRecheck || classified.blocked) return
    if (recheck.value === 'checking' || recheck.value === 'present' || recheck.value === 'absent') return
    const target = options.memberID(), channel = options.context().channel
    const ownedFocus = options.panel.value?.contains(document.activeElement) ?? false
    const marker = ++generation
    recheck.value = 'checking'
    try {
      const rosters = await loadVoiceRosters()
      if (!applies(marker)) return
      recheck.value = kickRosterVerdict(rosters, channel, target)
    } catch {
      if (!applies(marker)) return
      recheck.value = 'unavailable'
    }
    await settleFocus(ownedFocus)
  }

  return { pending, failure, blocked, recheck, run, checkState, dispose: () => { disposed = true } }
}