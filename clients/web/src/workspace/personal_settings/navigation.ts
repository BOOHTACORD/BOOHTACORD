import { nextTick, onBeforeUnmount, provide, ref, watch, type InjectionKey, type Ref } from 'vue'
import type { Destination, ProfileTab } from './menu'

export const scrollMemory: InjectionKey<Map<Destination, number>> = Symbol('settings-scroll')

export interface ProfilePanel {
  hasUnsavedChanges: boolean
  discardChanges(): void
}

export function usePersonalSettings(
  account: () => string,
  panel: Ref<string>,
  open: (target: 'profile' | 'audio') => void,
  profile: Ref<ProfilePanel | null>,
  guard: (action: () => void) => Promise<void>,
) {
  const tab = ref<ProfileTab>('profile')
  const last = ref<Destination>('profile')
  const positions = new Map<Destination, number>()
  provide(scrollMemory, positions)
  let frame: number | undefined
  function reset() {
    tab.value = 'profile'
    last.value = 'profile'
    positions.clear()
    if (frame !== undefined) window.cancelAnimationFrame(frame)
  }
  watch(account, reset, { flush: 'sync' })
  onBeforeUnmount(reset)
  watch(panel, value => {
    if (value === 'profile') last.value = tab.value
    if (value === 'audio') last.value = value
  }, { flush: 'sync' })
  function request(destination: Destination = last.value, fromTab = false) {
    const target = destination === 'audio' ? 'audio' : 'profile'
    const same = target === panel.value && destination === last.value
    const apply = () => {
      if (!same && target === 'profile' && panel.value === target) profile.value?.discardChanges()
      last.value = destination
      if (destination !== 'audio') tab.value = destination
      if (!fromTab) open(target)
      void nextTick(() => {
        if (frame !== undefined) window.cancelAnimationFrame(frame)
        frame = window.requestAnimationFrame(() => {
          if (panel.value !== target || last.value !== destination) return
          const selector = target === 'audio' ? '.audio-settings'
            : fromTab ? '#profile-tab-' + destination : '#profile-settings-title'
          document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
        })
      })
    }
    if (same) apply()
    else return guard(apply)
  }
  return { tab, last, request }
}
