<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { neighbor, reveal } from './emoji_navigation'
import type { EmojiEntry } from './emoji_catalog'

const props = defineProps<{ entries: EmojiEntry[]; label: string; quick?: boolean }>()
const emit = defineEmits<{ select: [emoji: string]; empty: [] }>()
const root = ref<HTMLElement>()
const columns = ref(1)
const active = ref(props.entries[0]?.emoji)
const rows = computed(() => {
  const result = []
  for (let i = 0; i < props.entries.length; i += columns.value) result.push(props.entries.slice(i, i + columns.value))
  return result
})
const buttons = () => [...(root.value?.querySelectorAll<HTMLButtonElement>('button[data-emoji]') ?? [])]
function focus(button?: HTMLButtonElement) {
  if (!root.value || !button) return
  button.focus({ preventScroll: true })
  reveal(button, props.quick ? root.value : root.value.parentElement!)
}
function navigate(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const items = buttons()
  const cells = items.map(item => {
    const rect = item.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })
  const index = items.indexOf(document.activeElement as HTMLButtonElement)
  focus(items[neighbor(cells, index, event.key, event.ctrlKey)])
}
watch([() => props.entries, columns], async ([entries], [previous]) => {
  const owned = root.value?.contains(document.activeElement)
  if (!entries.some(e => e.emoji === active.value)) {
    const index = previous.findIndex(e => e.emoji === active.value)
    active.value = entries[Math.min(Math.max(0, index), entries.length - 1)]?.emoji
  }
  if (!owned) return
  await nextTick()
  if (!root.value || (document.activeElement !== document.body && !root.value.contains(document.activeElement))) return
  if (entries.length) focus(buttons().find(b => b.tabIndex === 0))
  else emit('empty')
})
let observer: ResizeObserver | undefined
onMounted(() => {
  const grid = root.value!
  function measure() {
    if (!props.quick) columns.value = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const focused = document.activeElement
    if (focused instanceof HTMLButtonElement && grid.contains(focused)) focus(focused)
  }
  measure()
  observer = new ResizeObserver(measure)
  observer.observe(grid)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div v-if="quick" ref="root" class="emoji-quick" role="group" :aria-label="label" @keydown="navigate">
    <button v-for="e in entries" :key="e.emoji" type="button" data-emoji :aria-label="e.name"
      :tabindex="e.emoji === active ? 0 : -1" @focus="active = e.emoji" @click="emit('select', e.emoji)">{{ e.emoji }}</button>
  </div>
  <div v-else ref="root" class="emoji-grid" :role="entries.length ? 'grid' : undefined"
    :aria-label="entries.length ? label : undefined" @keydown="navigate">
    <div v-for="(row, i) in rows" :key="i" role="row">
      <div v-for="e in row" :key="e.emoji" role="gridcell">
        <button type="button" data-emoji :aria-label="e.name" :title="e.name" :tabindex="e.emoji === active ? 0 : -1"
          @focus="active = e.emoji" @click="emit('select', e.emoji)">{{ e.emoji }}</button>
      </div>
    </div>
  </div>
</template>
