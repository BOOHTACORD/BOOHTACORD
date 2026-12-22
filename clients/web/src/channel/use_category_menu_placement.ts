import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { placeCategoryMenu } from './category_menu_placement'

export interface CategoryMenuBox { x: number; y: number; maxHeight: number }

// Owns the measured placement lifecycle of the open category menu: the initial
// measurement after opening, content/box changes through a ResizeObserver and
// viewport/scale changes through window/visual-viewport resize listeners.
export function useCategoryMenuPlacement(menu: Ref<HTMLElement | null>, anchor: Ref<{ x: number; y: number } | null>) {
  const box = ref<CategoryMenuBox>({ x: 0, y: 0, maxHeight: 0 })
  let frame = 0
  let observer: ResizeObserver | undefined
  function measure(): void {
    const element = menu.value
    const point = anchor.value
    if (!element || !point) return
    const placed = placeCategoryMenu(
      { width: innerWidth, height: innerHeight }, point,
      { width: element.getBoundingClientRect().width, height: element.scrollHeight },
    )
    const current = box.value
    if (placed.x !== current.x || placed.y !== current.y || placed.maxHeight !== current.maxHeight) {
      box.value = { x: placed.x, y: placed.y, maxHeight: placed.maxHeight }
    }
  }
  function schedule(): void {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(measure)
  }
  onMounted(() => {
    observer = new ResizeObserver(schedule)
    window.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('resize', schedule)
  })
  watch(menu, element => {
    observer?.disconnect()
    if (element) observer?.observe(element)
  })
  onBeforeUnmount(() => {
    cancelAnimationFrame(frame)
    observer?.disconnect()
    window.removeEventListener('resize', schedule)
    window.visualViewport?.removeEventListener('resize', schedule)
  })
  return { box, measure }
}
