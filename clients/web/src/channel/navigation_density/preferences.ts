import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, readonly, ref, shallowRef, watch, type InjectionKey, type ShallowRef } from 'vue'

type Density = 'compact' | 'regular'
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>

export function createNavigationDensity(account: string, origin: string, storage: StoragePort | null) {
  const key = 'boohtacord:navigation-density:' + encodeURIComponent(origin) + ':' + encodeURIComponent(account) + ':v1'
  const value = ref<Density>('regular')
  const unsaved = ref(false)
  try {
    if (storage?.getItem(key) === 'compact') value.value = 'compact'
  } catch {
    unsaved.value = true
  }
  function select(mode: Density) {
    value.value = mode
    try {
      storage?.setItem(key, mode)
      unsaved.value = !storage
    } catch {
      unsaved.value = true
    }
  }
  return { value: readonly(value), select, unsaved: readonly(unsaved) }
}

function preferences(account: string) {
  let storage: StoragePort | null = null
  if (typeof window !== 'undefined') {
    try { storage = window.localStorage } catch { /* limited browser storage */ }
  }
  return createNavigationDensity(account, typeof location === 'undefined' ? '' : location.origin, storage)
}

const owner: InjectionKey<ShallowRef<ReturnType<typeof preferences>>> = Symbol('navigation-density')

export function injectNavigationDensity() {
  return inject(owner, null)
}

export function provideNavigationDensity(account: () => string) {
  retainFocusOnTextResize()
  const current = shallowRef(preferences(account()))
  provide(owner, current)
  watch(account, next => { current.value = preferences(next) }, { flush: 'sync' })
  const density = computed(() => current.value.value.value)
  watch(density, async () => {
    const list = document.querySelector<HTMLElement>('#nav-sidebar .nav-content')
    if (!list?.scrollTop) return
    const top = list.getBoundingClientRect().top
    const row = Array.from(list.querySelectorAll<HTMLElement>('.channel-button,.voice-member-row,.voice-roster-member'))
      .find(item => item.getBoundingClientRect().bottom > top)
    if (!row) return
    const previous = row.getBoundingClientRect().top
    const initial = current.value
    await nextTick()
    if (row.isConnected && initial === current.value) list.scrollTop += row.getBoundingClientRect().top - previous
  })
  return density
}

function retainFocusOnTextResize() {
  let dispose: (() => void) | undefined
  onMounted(() => {
    const list = document.querySelector<HTMLElement>('#nav-sidebar .nav-content')
    if (!list || typeof ResizeObserver === 'undefined') return
    const textSize = () => getComputedStyle(document.documentElement).fontSize
    let size = textSize()
    const observer = new ResizeObserver(() => {
      const current = textSize()
      if (current === size) return
      size = current
      const button = document.activeElement
      if (!(button instanceof HTMLElement) || button === list || !list.contains(button) || !list.clientHeight) return
      const bounds = list.getBoundingClientRect()
      const row = button.getBoundingClientRect()
      // Keep the focus outline inside this scroller. Leave the page and other panels alone.
      const above = row.top - bounds.top - 6
      const below = row.bottom - bounds.bottom + 6
      if (above < 0 || below > 0) list.scrollTop += above < 0 ? above : below
    })
    const track = (event: FocusEvent) => {
      size = textSize()
      observer.disconnect()
      observer.observe(list)
      if (event.target instanceof HTMLElement) {
        observer.observe(event.target)
        const rows = event.target.closest('nav')
        if (rows) observer.observe(rows)
      }
    }
    list.addEventListener('focusin', track)
    dispose = () => { observer.disconnect(); list.removeEventListener('focusin', track) }
  })
  onBeforeUnmount(() => dispose?.())
}
