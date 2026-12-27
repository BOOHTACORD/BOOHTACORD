import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

export const sections = [
  ['profile', 'Профиль'],
  ['audio', 'Звук'],
  ['notifications', 'Уведомления'],
  ['security', 'Безопасность'],
  ['about', 'О приложении'],
] as const
export type Destination = typeof sections[number][0]
export type ProfileTab = Exclude<Destination, 'audio'>

export function useSettingsMenu(current: () => Destination, select: (value: Destination) => void) {
  const trigger = ref<HTMLButtonElement>()
  const menu = ref<HTMLElement>()
  const expanded = ref(false)
  const index = ref(0)

  function move(to: number) {
    expanded.value = true
    index.value = (to + sections.length) % sections.length
    void nextTick(() => menu.value?.querySelector<HTMLElement>('[tabindex="0"]')?.focus())
  }
  function close() {
    expanded.value = false
    trigger.value?.focus({ preventScroll: true })
  }
  function toggle() {
    if (expanded.value) close()
    else move(Math.max(0, sections.findIndex(([id]) => id === current())))
  }
  function choose(id: Destination) {
    close()
    select(id)
  }
  function keys(event: KeyboardEvent) {
    switch (event.key) {
      case 'ArrowDown': move(index.value + 1); break
      case 'ArrowUp': move(index.value - 1); break
      case 'Home': move(0); break
      case 'End': move(-1); break
      case 'Escape': close(); break
      case 'Tab': expanded.value = false; return
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
  }
  function outside(event: Event) {
    if (!expanded.value || !(event.target instanceof Node)) return
    if (!trigger.value?.contains(event.target) && !menu.value?.contains(event.target)) expanded.value = false
  }
  onMounted(() => {
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('focusin', outside, true)
  })
  return { menu, trigger, expanded, index, move, toggle, choose, keys }
}
