import { nextTick, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createChannelReadback, createSharedReadbackAdmission } from './topology_readback'

// Contract of the bounded readback leaf: the shared admission latches synchronously across owners
// until the actual loading falls — or never rises in a standalone mount — and the owner composable
// refuses while its own mutation is held, admits exactly one changed, refuses same-task duplicates
// through the shared gate and hands the focus back only to a trigger that actually held it.

const eventOn = (target: unknown) => ({ currentTarget: target }) as unknown as MouseEvent

function element(options: { disabled?: boolean } = {}): HTMLElement {
  return { focus: vi.fn(), isConnected: true, hasAttribute: (name: string) => name === 'disabled' && options.disabled === true } as unknown as HTMLElement
}

function ownerFixture(admitReadback?: () => boolean) {
  const changes: number[] = []
  const refreshing = ref(false), editorPending = ref(false), selection = ref('text-b')
  const fallback = element()
  const doc = { activeElement: null as unknown, body: { body: true } }
  vi.stubGlobal('document', doc)
  const readback = createChannelReadback({
    topologyRefreshing: () => refreshing.value, editorPending: () => editorPending.value,
    selection: () => selection.value, changed: () => changes.push(1), focusFallback: () => fallback,
    ...(admitReadback ? { admitReadback } : {}),
  })
  return { changes, doc, fallback, refreshing, editorPending, selection, readback }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('shared explicit readback admission', () => {
  it('latches synchronously across owners until the actual loading falls', async () => {
    const refreshing = ref(false)
    const admit = createSharedReadbackAdmission(() => refreshing.value)
    expect(admit()).toBe(true)
    expect(admit(), 'the same-task cross-owner duplicate is refused').toBe(false)
    refreshing.value = true
    await nextTick()
    expect(admit(), 'a held readback refuses every duplicate').toBe(false)
    refreshing.value = false
    await nextTick()
    expect(admit(), 'the settled readback frees the next admission').toBe(true)
  })

  it('never deadlocks when the readback never rises in a standalone mount', async () => {
    const refreshing = ref(false)
    const admit = createSharedReadbackAdmission(() => refreshing.value)
    expect(admit()).toBe(true)
    await nextTick()
    expect(admit(), 'the never-risen readback must not latch forever').toBe(true)
  })
})

describe('owner readback composable', () => {
  it('refuses while the owner mutation is held and admits exactly one changed', async () => {
    const { changes, editorPending, refreshing, readback } = ownerFixture()
    editorPending.value = true
    readback.request(eventOn(element()))
    expect(changes, 'the held owner mutation refuses the readback').toHaveLength(0)
    editorPending.value = false
    refreshing.value = true
    readback.request(eventOn(element()))
    expect(changes, 'the actual loading refuses a new readback').toHaveLength(0)
    refreshing.value = false
    readback.request(eventOn(element()))
    expect(changes, 'the admitted readback emits exactly one changed').toHaveLength(1)
    expect(readback.busy.value).toBe(true)
    readback.request(eventOn(element()))
    expect(changes, 'the local pending refuses the same-owner same-task duplicate').toHaveLength(1)
    await nextTick()
    expect(readback.busy.value, 'the never-risen readback releases the owner busy').toBe(false)
  })

  it('refuses the cross-owner duplicate through the shared gate without latching busy', () => {
    const { changes, readback } = ownerFixture(() => false)
    readback.request(eventOn(element()))
    expect(changes, 'the shared refusal emits no changed').toHaveLength(0)
    expect(readback.busy.value, 'a refused duplicate latches no owner busy').toBe(false)
  })

  it('hands the focus back only to a trigger that actually held it and lost it to the body', async () => {
    const trigger = element()
    const { doc, readback } = ownerFixture()
    doc.activeElement = trigger
    readback.request(eventOn(trigger))
    doc.activeElement = doc.body
    await readback.release()
    expect(trigger.focus, 'the held trigger regains its focus').toHaveBeenCalledTimes(1)
  })

  it('never steals an independent focus, a changed selection or a still-held trigger', async () => {
    const trigger = element(), other = element(), held = element({ disabled: true })
    const { doc, fallback, readback, selection } = ownerFixture()
    doc.activeElement = trigger
    readback.request(eventOn(trigger))
    doc.activeElement = other
    await readback.release()
    expect(trigger.focus, 'an independent focus is never stolen from').not.toHaveBeenCalled()
    doc.activeElement = held
    readback.request(eventOn(held))
    selection.value = 'text-c'
    doc.activeElement = doc.body
    await readback.release()
    expect(held.focus, 'a changed selection never moves the focus').not.toHaveBeenCalled()
    doc.activeElement = held
    readback.request(eventOn(held))
    doc.activeElement = doc.body
    await readback.release()
    expect(held.focus, 'a disabled trigger never regains the focus').not.toHaveBeenCalled()
    expect(fallback.focus, 'the disappearing trigger hands the focus to the owner fallback').toHaveBeenCalledTimes(1)
  })
})
