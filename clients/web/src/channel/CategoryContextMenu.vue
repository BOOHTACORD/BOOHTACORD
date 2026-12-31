<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import type { ChannelTopology, TopologyCategory } from './topology_client'
import type { PermissionValues } from '../authorization/permission_keys'
import { renameCategory } from './category_mutation_client'
import { useCategoryMenuPlacement } from './use_category_menu_placement'
import { useCategoryMenuRovingFocus } from './use_category_menu_roving_focus'
import { focusAdjacentTo, stableNavigationControl } from './category_menu_focus'
import { menuIntentIsCurrent, watchCategoryMenuIntent, watchMenuIntentTarget, type MenuIntent } from './category_menu_intent'

const props = defineProps<{ topology: ChannelTopology; permissions?: PermissionValues; accountId: string }>()
const emit = defineEmits<{ createGlobal: []; createInCategory: [category: TopologyCategory]; deleteCategory: [category: TopologyCategory]; changed: [] }>()
const categoryMenu = ref<MenuIntent | null>(null)
const menuElement = ref<HTMLElement | null>(null)
const captionId = useId()
const trigger = ref<HTMLElement | null>(null)
const menuError = ref('')
let renamePending = false
const { box: placement, measure: measurePlacement } = useCategoryMenuPlacement(menuElement, categoryMenu)
const { activeItem, menuitemTabindex, focusMenuItem, onMenuKeydown, hasEnabledItems } = useCategoryMenuRovingFocus(menuElement, exitMenu)

// Owners mutate actor, revision and targets in place; scalar watchers dismiss stale intents.
watchCategoryMenuIntent(() => props.accountId, () => props.topology, categoryMenu, () => close())
watchMenuIntentTarget(() => props.topology, categoryMenu)
// In-place permission/channel changes keep exactly one safe enabled roving stop.
watch(() => props.permissions, reconcileMenuFocus, { flush: 'post', deep: true })
watch(() => categoryMenu.value?.category.channels.length, reconcileMenuFocus, { flush: 'post' })

function guardedIntent(granted: boolean): MenuIntent | undefined {
  const intent = categoryMenu.value
  if (intent && menuIntentIsCurrent(intent, categoryMenu.value, props.accountId, props.topology) && granted) return intent
  close(false)
  return undefined
}
function reconcileMenuFocus(): void {
  if (!categoryMenu.value) return
  const active = activeItem.value
  if (active && active.isConnected && !active.disabled) return
  if (hasEnabledItems()) focusMenuItem(0)
  else if (!document.activeElement || document.activeElement === document.body || menuElement.value?.contains(document.activeElement)) stableNavigationControl(trigger.value, categoryMenu.value.category.name)?.focus()
}
function exitMenu(shiftKey: boolean): void {
  const opener = stableNavigationControl(trigger.value, categoryMenu.value?.category.name ?? '')
  categoryMenu.value = null
  activeItem.value = null
  void nextTick(() => focusAdjacentTo(opener, shiftKey))
}
function openAt(point: { x: number; y: number }, opener: HTMLElement | null, category: TopologyCategory): void {
  if (!props.permissions) return
  trigger.value = opener
  categoryMenu.value = { ...point, category, revision: props.topology.revision, actor: props.accountId }
  menuError.value = ''
  activeItem.value = null
  void nextTick(() => { measurePlacement(); focusMenuItem(0, false) })
}
function open(event: MouseEvent, category: TopologyCategory): void {
  // Pointer opening always follows a dismissing pointerdown; a contextmenu with the menu still open is the keyboard invocation's duplicate.
  if (categoryMenu.value) return
  const categoryElement = event.currentTarget as HTMLElement
  const opener = (event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null)
    ?? categoryElement.querySelector<HTMLElement>('.channel-category-disclosure')
  openAt({ x: event.clientX, y: event.clientY }, opener, category)
}
function openFromKeyboard(opener: HTMLElement, category: TopologyCategory): void {
  const rect = opener.getBoundingClientRect()
  openAt({ x: rect.left, y: rect.bottom }, opener, category)
}
function close(restoreFocus: boolean | 'sync' = true): void {
  const categoryName = categoryMenu.value?.category.name ?? ''
  categoryMenu.value = null
  activeItem.value = null
  if (restoreFocus === 'sync') stableNavigationControl(trigger.value, categoryName)?.focus({ preventScroll: true }); else if (restoreFocus) void nextTick(() => stableNavigationControl(trigger.value, categoryName)?.focus())
}
function dismissOnOutsidePointer(event: PointerEvent): void {
  if (!categoryMenu.value || !(event.target instanceof Node) || menuElement.value?.contains(event.target)) return
  close(false)
}
function dismissOnKeydown(event: KeyboardEvent): void {
  if (!categoryMenu.value) return
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
  // Tab is only owned here when focus is not inside the menu; the empty-menu case keeps focus on the opener.
  else if (event.key === 'Tab' && !(event.target instanceof Node && menuElement.value?.contains(event.target))) { event.preventDefault(); exitMenu(event.shiftKey) }
}
onMounted(() => {
  document.addEventListener('pointerdown', dismissOnOutsidePointer, true)
  document.addEventListener('keydown', dismissOnKeydown, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', dismissOnOutsidePointer, true)
  document.removeEventListener('keydown', dismissOnKeydown, true)
})
function createIn(): void { const intent = guardedIntent(canCreate()); if (intent) { close('sync'); emit('createInCategory', intent.category) } }
function createGlobal(): void { const intent = guardedIntent(Boolean(props.permissions?.['category.create'])); if (intent) { close('sync'); emit('createGlobal') } }
function deleteCategory(): void { const intent = guardedIntent(Boolean(props.permissions?.['category.delete'])); if (!intent) return; const live = props.topology.categories.find(({ id }) => id === intent.category.id) ?? intent.category; if (live.channels.length > 0) { close(); return } close('sync'); emit('deleteCategory', live) }
async function rename(): Promise<void> {
  const intent = categoryMenu.value
  if (!intent || renamePending || !props.permissions?.['category.create']) return
  if (!menuIntentIsCurrent(intent, categoryMenu.value, props.accountId, props.topology)) { close(false); return }
  const name = window.prompt('Новое название раздела', intent.category.name)?.trim()
  if (!name) return
  renamePending = true
  // Completion belongs to this intent only: a later menu stays open; the change is reported to the same actor.
  try { await renameCategory(intent.category.id, name, intent.revision); if (intent.actor === props.accountId) emit('changed'); if (categoryMenu.value === intent) close() }
  catch (cause) { if (categoryMenu.value === intent) menuError.value = cause instanceof Error ? cause.message : 'Не удалось переименовать раздел.' }
  finally { renamePending = false }
}
function canCreate(): boolean { const p = props.permissions; return Boolean(p && (p['category.create'] || p['channel.text.create'] || p['channel.voice.create'])) }
defineExpose({ open, openFromKeyboard })
</script>

<template>
  <div v-if="categoryMenu" ref="menuElement" class="category-context-menu" role="menu" :aria-labelledby="captionId" @keydown="onMenuKeydown" :style="{ left: `${placement.x}px`, top: `${placement.y}px`, maxHeight: `${placement.maxHeight}px` }">
    <span :id="captionId" class="category-context-caption">Раздел «{{ categoryMenu.category.name }}»</span>
    <button v-if="canCreate()" type="button" role="menuitem" data-menuitem="create-in" :tabindex="menuitemTabindex('create-in')" @click="createIn"><span class="category-context-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14" /></svg></span>Создать канал...</button>
    <button v-if="props.permissions?.['category.create']" type="button" role="menuitem" data-menuitem="create-global" :tabindex="menuitemTabindex('create-global')" @click="createGlobal"><span class="category-context-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h6l2 2h10v13H3V5Z" /></svg></span>Создать раздел...</button>
    <div class="category-context-separator" role="separator" />
    <button v-if="props.permissions?.['category.create']" type="button" role="menuitem" data-menuitem="rename" :tabindex="menuitemTabindex('rename')" @click="rename"><span class="category-context-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m16 3 5 5L8 21H3v-5L16 3ZM14 5l5 5" /></svg></span>Переименовать раздел...</button>
    <button v-if="props.permissions?.['category.delete']" type="button" role="menuitem" data-menuitem="delete" :tabindex="menuitemTabindex('delete')" :disabled="categoryMenu.category.channels.length > 0" @click="deleteCategory"><span class="category-context-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></svg></span>Удалить раздел...</button>
    <p v-if="categoryMenu.category.channels.length > 0" class="category-context-hint">Сначала уберите каналы из раздела.</p><p v-if="menuError" role="alert">{{ menuError }}</p>
  </div>
</template>