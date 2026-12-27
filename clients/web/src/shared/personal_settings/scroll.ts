import { inject, onBeforeUnmount, onMounted, watch, type InjectionKey, type Ref } from 'vue'
import type { Destination } from './menu'

export const scrollMemory: InjectionKey<Map<Destination, number>> = Symbol('settings-scroll')

export function useSectionScroll(
  root: Ref<HTMLElement | null>,
  section: () => Destination,
  ready: () => boolean,
) {
  const positions = inject(scrollMemory, null)
  if (!positions) return
  const remember = (target: Destination) => {
    if (root.value && ready()) positions.set(target, root.value.scrollTop)
  }
  function restore() {
    if (root.value && ready()) root.value.scrollTop = positions!.get(section()) ?? 0
  }
  onMounted(restore)
  onBeforeUnmount(() => remember(section()))
  watch(section, (_, previous) => remember(previous), { flush: 'pre' })
  watch([section, ready], restore, { flush: 'post' })
}
