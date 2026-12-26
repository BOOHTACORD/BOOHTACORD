<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { emojiCatalog, mergeEmojiNames, quickEmoji, searchEmoji, updateRecentEmoji, type EmojiEntry } from './emoji_catalog'

import { reveal } from './emoji_navigation'
import EmojiGrid from './EmojiGrid.vue'

const props = defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ select: [emoji: string]; close: [] }>()
const root = ref<HTMLElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const search = ref<HTMLInputElement | null>(null)
const open = ref(false)
const failed = ref(false)
const quick = quickEmoji.map(emoji => ({ emoji, name: 'Добавить ' + emoji, group: 'quick' }))
let request = 0
let catalogLoaded = false
const expanded = ref(false)
const query = ref('')
const recent = ref<string[]>([])
const allEntries = ref<EmojiEntry[]>(emojiCatalog)
const visibleCount = ref(120)
const catalog = computed(() => new Map(allEntries.value.map((entry) => [entry.emoji, entry])))
const matches = computed(() => searchEmoji(query.value, allEntries.value))
const visibleMatches = computed(() => matches.value.slice(0, visibleCount.value))
const recentEntries = computed(() => recent.value.map((emoji) => catalog.value.get(emoji)).filter((entry) => entry !== undefined))

function choose(emoji: string): void {
  if (!open.value || props.disabled) return
  recent.value = updateRecentEmoji(recent.value, emoji)
  try { localStorage.setItem('boohtacord-recent-emoji', JSON.stringify(recent.value)) } catch { /* storage may be unavailable */ }
  hide()
  emit('select', emoji)
}
function hide() { ++request; open.value = false }
function close(): void { hide(); emit('close') }
watch(() => props.disabled, disabled => { if (disabled && open.value) close() })
async function show(): Promise<void> {
  if (props.disabled || open.value) return
  open.value = true
  failed.value = false
  visibleCount.value = 120
  expanded.value = false
  query.value = ''
  await nextTick()
  menu.value?.querySelector<HTMLButtonElement>('button[data-emoji]')?.focus({ preventScroll: true })
}
function toggle(): void { if (open.value) close(); else void show() }
async function expand() {
  const id = ++request
  expanded.value = true
  failed.value = false
  await nextTick()
  if (id !== request) return
  search.value?.focus({ preventScroll: true })
  try {
    if (catalogLoaded) return
    // A failed dynamic import can stay rejected for the lifetime of the tab.
    const response = await fetch(new URL('./emoji_full_catalog.json', import.meta.url))
    if (!response.ok) throw new Error('Emoji catalog unavailable')
    const entries: EmojiEntry[] = await response.json()
    if (id !== request) return
    allEntries.value = mergeEmojiNames(entries)
    catalogLoaded = true
  } catch {
    if (id === request) failed.value = true
  }
}
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.isComposing) return
  event.preventDefault()
  event.stopPropagation()
  close()
  const mobile = root.value?.closest('.message-composer')?.querySelector<HTMLElement>('.attachment-trigger')
  const target = trigger.value?.getClientRects().length ? trigger.value : mobile
  target?.focus({ preventScroll: true })
}
async function more() {
  const start = visibleMatches.value.length
  visibleCount.value += 120
  await nextTick()
  const list = menu.value?.querySelector<HTMLElement>('.emoji-results')
  const item = list?.querySelectorAll<HTMLButtonElement>('[data-emoji]')[start]
  if (list && item) {
    item.focus({ preventScroll: true })
    reveal(item, list)
  }
}
function onOutside(event: PointerEvent): void { if (open.value && event.target instanceof Node && !root.value?.contains(event.target)) hide() }
onMounted(() => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem('boohtacord-recent-emoji') ?? '[]')
    if (Array.isArray(stored)) recent.value = [...new Set(stored)].filter((emoji): emoji is string => typeof emoji === 'string' && emoji.length <= 16).slice(0, 12)
  } catch { /* storage may be unavailable */ }
  document.addEventListener('pointerdown', onOutside)
})
onBeforeUnmount(() => { ++request; document.removeEventListener('pointerdown', onOutside) })
defineExpose({ show })
</script>

<template>
  <span ref="root" class="emoji-picker">
    <button ref="trigger" class="emoji-trigger" type="button" aria-label="Добавить emoji" :aria-expanded="open" :disabled="disabled" @click="toggle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M8 8h.01M16 8h.01"/></svg></button>
    <div v-if="open" ref="menu" class="emoji-menu" role="dialog" aria-label="Выбор emoji" @keydown="onKeydown">
      <EmojiGrid quick label="Быстрые emoji" :entries="quick" @select="choose" />
      <button v-if="!expanded" class="emoji-expand" type="button" @click="expand">Все emoji</button>
      <template v-else>
        <label class="emoji-search">Поиск emoji<input ref="search" v-model="query" type="search" placeholder="Название или символ"></label>
        <div v-if="recentEntries.length && !query" class="emoji-recent">
          <strong>Недавние</strong>
          <EmojiGrid label="Недавние" :entries="recentEntries" @select="choose" />
        </div>
        <div class="emoji-results">
          <div v-if="failed" role="alert">Каталог не загрузился. <button type="button" class="emoji-more" @click="expand">Повторить</button></div>
          <EmojiGrid label="Все emoji" :entries="visibleMatches" @select="choose" @empty="search?.focus()" />
          <button v-if="matches.length > visibleCount" class="emoji-more" type="button" @click="more">Показать ещё</button>
          <p v-if="!matches.length" role="status">Совпадений нет.</p>
        </div>
      </template>
    </div>
  </span>
</template>
