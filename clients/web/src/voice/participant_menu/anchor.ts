/** Pointer or keyboard opening anchor and the element to restore focus to on Escape. */
export interface ParticipantMenuAnchor {
  x: number
  y: number
  anchorRect: DOMRect | null
  initiator: HTMLElement | null
}

/**
 * Opening-anchor geometry for the roster row entries (issue #963 U09 B, Web packet 3): each
 * builder resolves the row's real outer trigger — the pressed card/trailing button for pointer
 * entries, the actually focused control for keyboard entries — so the accepted surface returns
 * focus to the trigger the user really used. No state lives here.
 */

export function pointerRowAnchor(row: HTMLElement, event: MouseEvent): ParticipantMenuAnchor {
  const pressed = event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null
  const initiator = pressed && row.contains(pressed) ? pressed : row.querySelector<HTMLElement>('.member-card')
  return { x: event.clientX, y: event.clientY, anchorRect: null, initiator }
}

export function keyboardRowAnchor(row: HTMLElement): ParticipantMenuAnchor {
  const focused = document.activeElement
  const initiator = focused instanceof HTMLElement && row.contains(focused) ? focused : row.querySelector<HTMLElement>('.member-card')
  return { x: 0, y: 0, anchorRect: initiator?.getBoundingClientRect() ?? null, initiator }
}

export function triggerAnchor(trigger: HTMLElement): ParticipantMenuAnchor {
  return { x: 0, y: 0, anchorRect: trigger.getBoundingClientRect(), initiator: trigger }
}