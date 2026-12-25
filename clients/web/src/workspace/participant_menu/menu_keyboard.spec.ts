import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Ref } from 'vue'
import { useMenuKeyboard } from './menu_keyboard'

// Public-contract cases for the extracted keyboard/roving-focus leaf (issue #963 U09 B): the Tab
// cycle with its boundary hand-off, the inherited arrow navigation and the focusin command tracking.
function control(options: { menuAction?: string | null; role?: string | null } = {}) {
  const { menuAction = null, role = null } = options
  return {
    dataset: { menuAction: menuAction ?? undefined },
    getAttribute: (name: string) => (name === 'data-menu-action' ? menuAction : name === 'role' ? role : null),
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ top: 0, bottom: 20, left: 0, right: 20 }),
    focus: vi.fn(),
  } as unknown as HTMLElement
}
function rovingItems() { return [control({ menuAction: 'open-profile', role: 'menuitem' }), control({ menuAction: 'open-dm', role: 'menuitem' }), control({ menuAction: 'watch-screen', role: 'menuitem' })] }

function harness(options: { items?: HTMLElement[]; stops?: HTMLElement[]; outside?: HTMLElement[]; open?: boolean } = {}) {
  const items = options.items ?? []
  const stops = options.stops ?? items
  const page = [...new Set([...items, ...stops, ...(options.outside ?? [])])]
  const active: { value: HTMLElement | null } = { value: null }
  vi.stubGlobal('document', { querySelectorAll: () => page, get activeElement() { return active.value } })
  const surface = {
    querySelectorAll: (selector: string) => (selector.includes('menuitem') ? items : stops),
    getClientRects: () => [{}], getBoundingClientRect: () => ({ top: 0, bottom: 200 }), scrollTop: 0,
    contains: (element: unknown) => items.includes(element as HTMLElement) || stops.includes(element as HTMLElement),
  } as unknown as HTMLElement
  const closed: boolean[] = []; const initiator = control()
  const menu = useMenuKeyboard(() => options.open ?? true, { value: surface } as unknown as Ref<HTMLElement | null>, () => initiator, (restoreFocus) => closed.push(restoreFocus))
  return { menu, active, closed, initiator }
}

function keyEvent(key: string, target: HTMLElement | null, shiftKey = false) {
  return { key, target, shiftKey, preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as KeyboardEvent
}

describe('participant menu keyboard focus', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('cycles Tab through the grouped stops without closing the surface', () => {
    const first = control(); const second = control(); const third = control()
    const h = harness({ stops: [first, second, third] })
    h.active.value = second
    const event = keyEvent('Tab', second)
    h.menu.onKeydown(event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(event.stopPropagation).toHaveBeenCalled()
    expect(third.focus).toHaveBeenCalled()
    expect(h.closed).toEqual([])
  })

  it('hands a boundary forward Tab to the natural outer stop, closing without focus restore', () => {
    const first = control(); const second = control(); const outside = control()
    const h = harness({ stops: [first, second], outside: [outside] })
    h.active.value = second
    const event = keyEvent('Tab', second)
    h.menu.onKeydown(event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(h.closed).toEqual([false])
    expect(outside.focus).toHaveBeenCalled()
  })

  it('falls back to the initiator when a boundary backward Tab finds no outer stop', () => {
    const first = control(); const second = control()
    const h = harness({ stops: [first, second] })
    h.active.value = first
    h.menu.onKeydown(keyEvent('Tab', first, true))
    expect(h.closed).toEqual([false])
    expect(h.initiator.focus).toHaveBeenCalled()
  })

  it('moves roving focus with ArrowDown and tracks the landed command', () => {
    const [first, second, third] = rovingItems()
    const h = harness({ items: [first, second, third] })
    h.active.value = first
    const event = keyEvent('ArrowDown', first)
    h.menu.onKeydown(event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(second.focus).toHaveBeenCalled()
    expect(h.menu.activeCommand.value).toBe('open-dm')
  })

  it('jumps to the first and last menu item with Home and End', () => {
    const [first, second, third] = rovingItems()
    const h = harness({ items: [first, second, third] })
    h.active.value = second
    h.menu.onKeydown(keyEvent('Home', second))
    expect(first.focus).toHaveBeenCalled()
    expect(h.menu.activeCommand.value).toBe('open-profile')
    h.menu.onKeydown(keyEvent('End', second))
    expect(third.focus).toHaveBeenCalled()
    expect(h.menu.activeCommand.value).toBe('watch-screen')
  })

  it('leaves non-menuitem targets and a closed surface alone', () => {
    const plain = control()
    const h = harness({ stops: [plain] })
    const event = keyEvent('ArrowDown', plain)
    h.menu.onKeydown(event)
    expect(event.preventDefault).not.toHaveBeenCalled()
    const closed = harness({ stops: [plain], open: false })
    const tab = keyEvent('Tab', plain)
    closed.menu.onKeydown(tab)
    expect(tab.preventDefault).not.toHaveBeenCalled()
    expect(closed.closed).toEqual([])
    expect(closed.menu.activeCommand.value).toBe('open-profile')
  })

  it('tracks the focused command on focusin and ignores controls without a menu action', () => {
    const kick = control({ menuAction: 'kick-voice' }); const plain = control()
    const h = harness({ stops: [kick, plain] })
    h.menu.onFocusIn({ target: plain } as unknown as FocusEvent)
    expect(h.menu.activeCommand.value).toBe('open-profile')
    h.menu.onFocusIn({ target: kick } as unknown as FocusEvent)
    expect(h.menu.activeCommand.value).toBe('kick-voice')
  })
})