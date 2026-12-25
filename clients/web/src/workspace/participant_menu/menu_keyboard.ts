import { ref, type Ref } from 'vue'
import { moveMenuFocus } from '../../channel/channel_context_menu_keyboard'
import type { ParticipantActionCommand } from '../participant_actions/types'
import { outsideNeighbor, surfaceStops } from './menu_surface'

// Keyboard and roving-focus leaf for the reusable participant menu surface (issue #963 U09 B).
// It owns the surface's grouped action focus: the roving tabindex command selection across the
// identity and moderation groups, the Tab cycle over the menu items, the volume controls and the
// moderation controls — a boundary Tab hands focus to the natural outer stop instead of trapping
// it — and the Arrow/Home/End menu-item navigation built on the accepted channel-menu keyboard
// helpers. The composition keeps the open/close lifecycle, the dispatch and every decision.
export function useMenuKeyboard(
  isOpen: () => boolean,
  surface: Ref<HTMLElement | null>,
  initiator: () => HTMLElement | null,
  close: (restoreFocus: boolean) => void,
): { activeCommand: Ref<ParticipantActionCommand>; onKeydown: (event: KeyboardEvent) => void; onFocusIn: (event: FocusEvent) => void } {
  const activeCommand = ref<ParticipantActionCommand>('open-profile')
  function moveTab(backwards: boolean): void {
    const element = surface.value
    if (!element) return
    const stops = surfaceStops(element)
    const next = stops[stops.indexOf(document.activeElement as HTMLElement) + (backwards ? -1 : 1)]
    if (next) { next.focus(); return }
    const neighbor = outsideNeighbor(element, backwards)
    const origin = initiator()
    close(false)
    ;(neighbor ?? origin)?.focus()
  }
  function onKeydown(event: KeyboardEvent): void {
    if (!isOpen() || !surface.value) return
    // The surface teleports beside the app root, so a workspace drawer focus trap that only knows
    // the panel's focusables must never see the surface's own Tab cycle and pull focus back into it.
    if (event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); moveTab(event.shiftKey); return }
    const target = event.target as HTMLElement | null
    if (target?.getAttribute('role') === 'menuitem' && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault()
      const action = moveMenuFocus(surface.value, event.key)
      if (action) activeCommand.value = action as ParticipantActionCommand
    }
  }
  function onFocusIn(event: FocusEvent): void {
    const action = (event.target as HTMLElement | null)?.getAttribute('data-menu-action')
    if (action) activeCommand.value = action as ParticipantActionCommand
  }
  return { activeCommand, onKeydown, onFocusIn }
}