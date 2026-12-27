import { computed, inject, nextTick, provide, readonly, ref, shallowRef, watch, type InjectionKey, type ShallowRef } from 'vue'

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
