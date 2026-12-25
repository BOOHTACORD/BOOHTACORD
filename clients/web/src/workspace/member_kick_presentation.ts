// Issue #965 U18 B packet 3: the member kick presentation mapping — the canonical state
// vocabulary shared by both Web member kick entry owners (the profile popover MemberPopover.vue
// and the roster feedback RosterKickFeedback.vue), both driven by the same #956 kick owner. This
// is a presentation mapping only: the owner keeps every transition, fence, gate and confirmation,
// and no line here turns a pending or unknown outcome into a success or claims a physical
// disconnect the server has not confirmed (ADR-005: a response reporting revoked logical leases
// never asserts that the SFU disconnect completed).

import type { VoiceKickResult } from '../identity/admin_directory_client'
import type { CommandFailureFeedback } from '../request_feedback'

/** The voice-roster snapshot's verdict about the captured target — logical presence only. */
export type KickRecheckState = 'checking' | 'present' | 'absent' | 'unavailable'

// The settled line stays inside the HTTP contract: a revoked-lease response proves the
// participant's logical access to the voice channel was revoked, never a physical disconnect;
// zero proves only that no active access was found to revoke — never that the participant
// already left or is disconnected.
export function kickResultMessage(result: VoiceKickResult): string {
  return result.revoked_leases
    ? 'Доступ участника к голосовому каналу отозван.'
    : 'Активный доступ участника к голосовому каналу не найден.'
}

// The pending line is a held in-flight attempt, never a completed disconnect, and names the
// captured target when the surface attributes the attempt to one named person.
export function kickPendingMessage(name?: string | null): string {
  return name ? `Отключаем участника ${name}…` : 'Отключаем участника…'
}

// The destructive confirmation names the action and, when the surface captured the target's name,
// the very target the attempt is fenced to.
export function kickConfirmationMessage(name?: string | null): string {
  return name ? `Отключить участника ${name} от голосового канала?` : 'Отключить участника от голосового канала?'
}

// The recheck reads the existing authoritative roster snapshot: one honest meaning per verdict,
// and the snapshot's silence about a room (it did not return it) stays an unknown, never an
// absence and never a physical-disconnect claim.
export function kickRecheckMessage(state: KickRecheckState): string {
  if (state === 'checking') return 'Проверяем состояние голосового канала…'
  if (state === 'present') return 'Участник по-прежнему в голосовом канале.'
  if (state === 'absent') return 'Участник не найден в текущем голосовом канале.'
  return 'Не удалось проверить состояние голосового канала.'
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

// The bounded fallback for a failure the shared classifier cannot classify further; raw server
// text, status details and secrets never reach the display through it.
export const kickFailureFallback = 'Не удалось отключить участника.'