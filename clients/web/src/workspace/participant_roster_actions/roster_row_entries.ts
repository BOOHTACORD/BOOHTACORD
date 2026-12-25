import type { ParticipantMenuAnchor } from '../participant_menu/menu_surface'
import { keyboardRowAnchor, pointerRowAnchor, triggerAnchor } from '../../voice/participant_menu/anchor'
import type { VoiceVolumeParticipant } from '../../voice/voice_volume_controls'

/** The row/tree entry edge of the roster composition (issue #963 U09 B): the trailing-trigger
 * registry plus the three row entries — right click / ContextMenu key, Shift+F10 / ContextMenu
 * key and the trailing trigger press — that build their anchors from the row's own elements and
 * forward to the composition's single open path. The entries never authorize a second time and
 * carry no menu state of their own. */
export function useRosterRowEntries(open: (accountID: string | null, anchor: ParticipantMenuAnchor) => void) {
  const rowTriggers = new Map<string, HTMLElement>()

  function registerTrigger(accountID: string | null | undefined, element: unknown): void {
    if (!accountID) return
    if (element instanceof HTMLElement) rowTriggers.set(accountID, element)
    else rowTriggers.delete(accountID)
  }

  /** Right click / ContextMenu key: pointer anchor, native menu suppressed, no row click runs. */
  function contextmenuRow(participant: VoiceVolumeParticipant, event: MouseEvent): void {
    event.preventDefault()
    open(participant.accountId, pointerRowAnchor(event.currentTarget as HTMLElement, event))
  }

  /** Shift+F10 / ContextMenu key on a focused row; preventDefault also suppresses the
   * browser-synthesized context menu so the surface opens exactly once. */
  function keydownRow(participant: VoiceVolumeParticipant, event: KeyboardEvent): void {
    if (!(event.key === 'F10' && event.shiftKey || event.key === 'ContextMenu')) return
    event.preventDefault()
    open(participant.accountId, keyboardRowAnchor(event.currentTarget as HTMLElement))
  }

  /** Trailing trigger press: its own rect anchor; the stop keeps the press from also activating
   * the row's profile/click path. */
  function triggerClick(participant: VoiceVolumeParticipant, event: MouseEvent): void {
    event.stopPropagation()
    open(participant.accountId, triggerAnchor(event.currentTarget as HTMLElement))
  }

  return { rowTriggers, registerTrigger, contextmenuRow, keydownRow, triggerClick }
}