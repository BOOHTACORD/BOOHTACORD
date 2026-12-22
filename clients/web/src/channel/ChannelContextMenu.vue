<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ChannelTopology, TopologyChannel } from './topology_client'
import type { PermissionValues } from '../authorization/permission_keys'
import { channelActions, channelMenuActions } from './member_topology/action_resolver'
import { ESTIMATED_MENU_HEIGHT, ESTIMATED_MENU_WIDTH, MENU_MARGIN, clampMenuPosition, placeMenu, seedScrollBaselines, type ScrollBaseline } from './channel_context_menu_placement'
import { focusableIndex, menuItems, moveMenuFocus, nextTabbableAfter, restoreFocusToTrigger } from './channel_context_menu_keyboard'
import { useChannelMenuDismissal } from './channel_context_menu_dismissal'

type MenuAction = 'open' | 'favorite' | 'destructive'
interface ChannelMenuState {
  channel: TopologyChannel
  favorite: boolean
  accountId: string
  revision: number
  x: number
  y: number
  anchorRect: DOMRect | null
}

const props = defineProps<{ topology: ChannelTopology; permissions?: PermissionValues; accountId: string }>()
const emit = defineEmits<{ select: [channel: TopologyChannel]; toggleFavorite: [channelId: string]; deleteChannel: [channel: TopologyChannel] }>()
const channelMenu = ref<ChannelMenuState | null>(null)
const menuElement = ref<HTMLElement | null>(null)
const trigger = ref<HTMLElement | null>(null)
const triggerIndex = ref(0)
const activeItem = ref<MenuAction>('open')
const scrollBaselines = new Map<EventTarget, ScrollBaseline>()

function applyPosition(): void {
  const element = menuElement.value
  const menu = channelMenu.value
  if (!element || !menu) return
  const placed = placeMenu(element, menu.x, menu.y, menu.anchorRect)
  menu.x = placed.x
  menu.y = placed.y
}
function show(state: ChannelMenuState, triggerElement: HTMLElement | null): void {
  trigger.value = triggerElement
  triggerIndex.value = focusableIndex(triggerElement)
  activeItem.value = 'open'
  seedScrollBaselines(triggerElement, scrollBaselines)
  const initial = clampMenuPosition(state.x, state.y, ESTIMATED_MENU_WIDTH, ESTIMATED_MENU_HEIGHT)
  channelMenu.value = { ...state, x: initial.x, y: initial.y }
  void nextTick(() => { applyPosition(); const menu = menuElement.value; if (menu) menuItems(menu)[0]?.focus({ preventScroll: true }) })
}
function open(event: MouseEvent, channel: TopologyChannel, favorite: boolean, triggerElement: HTMLElement | null): void {
  show({ channel, favorite, accountId: props.accountId, revision: props.topology.revision, anchorRect: null, x: event.clientX, y: event.clientY }, triggerElement)
}
function openAt(triggerElement: HTMLElement | null, anchorRect: DOMRect | null, channel: TopologyChannel, favorite: boolean): void {
  show({ channel, favorite, accountId: props.accountId, revision: props.topology.revision, anchorRect, x: anchorRect ? anchorRect.left : MENU_MARGIN, y: anchorRect ? anchorRect.bottom + 4 : MENU_MARGIN }, triggerElement)
}
function close(restoreFocus = true): void {
  channelMenu.value = null
  scrollBaselines.clear()
  if (restoreFocus) void nextTick(() => restoreFocusToTrigger(trigger.value, triggerIndex.value))
}
// One account+revision snapshot per menu; a newer snapshot invalidates it (#948). Element-wise multi-source comparison keeps an equal-revision topology swap inert.
watch([() => props.topology.revision, () => props.accountId], () => { if (channelMenu.value) close(true) })
// Losing the active destructive item must leave one safe enabled item focused (#948 R6).
watch(() => channelMenu.value ? channelMenuActions(props.permissions, channelMenu.value.channel.kind).destructive : true, available => {
  if (!channelMenu.value || available || activeItem.value !== 'destructive') return
  activeItem.value = 'open'
  if (menuElement.value) menuItems(menuElement.value)[0]?.focus({ preventScroll: true })
})
function onMenuKeydown(event: KeyboardEvent): void {
  const menu = menuElement.value
  if (!menu || !channelMenu.value) return
  if (event.key === 'Tab') {
    event.preventDefault()
    const next = nextTabbableAfter(trigger.value?.isConnected ? trigger.value : null, event.shiftKey)
    close(false)
    if (next) next.focus({ preventScroll: true })
    else void nextTick(() => restoreFocusToTrigger(trigger.value, triggerIndex.value))
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const action = moveMenuFocus(menu, event.key)
  if (action) activeItem.value = action as MenuAction
}
// Dispatch revalidates the bound snapshot, live target and permission, then delegates to the existing owners: selection, disclosure and ChannelTopologyActions.
function dispatch(action: MenuAction): void {
  const state = channelMenu.value
  if (!state) return
  if (state.accountId !== props.accountId || state.revision !== props.topology.revision) { close(true); return }
  const channel = props.topology.categories.flatMap(({ channels }) => channels).find(({ id }) => id === state.channel.id)
  if (!channel || (action === 'destructive' && !(props.permissions && channelActions(props.permissions, channel.kind).delete))) { close(true); return }
  if (action === 'destructive') {
    channelMenu.value = null
    scrollBaselines.clear()
    // The confirmation dialog owns focus from here and returns it on cancel.
    trigger.value?.focus({ preventScroll: true })
    emit('deleteChannel', channel)
    return
  }
  close(true)
  if (action === 'open') emit('select', channel)
  else emit('toggleFavorite', channel.id)
}
useChannelMenuDismissal(() => Boolean(channelMenu.value), menuElement, scrollBaselines, close)
onMounted(() => window.addEventListener('resize', applyPosition))
onBeforeUnmount(() => window.removeEventListener('resize', applyPosition))
defineExpose({ open, openAt })
</script>

<template>
  <div v-if="channelMenu" ref="menuElement" class="channel-context-menu" role="menu" :aria-label="`Действия с каналом ${channelMenu.channel.name}`" :style="{ left: `${channelMenu.x}px`, top: `${channelMenu.y}px` }" @keydown="onMenuKeydown">
    <span class="channel-context-caption">Канал «{{ channelMenu.channel.name }}»</span>
    <button type="button" role="menuitem" data-menu-action="open" :tabindex="activeItem === 'open' ? 0 : -1" @click="dispatch('open')">Открыть канал</button>
    <button type="button" role="menuitem" data-menu-action="favorite" :tabindex="activeItem === 'favorite' ? 0 : -1" @click="dispatch('favorite')">{{ channelMenu.favorite ? 'Убрать из избранного' : 'Добавить в избранное' }}</button>
    <template v-if="channelMenuActions(props.permissions, channelMenu.channel.kind).destructive">
      <div class="channel-context-separator" role="separator" />
      <button type="button" role="menuitem" data-menu-action="destructive" :tabindex="activeItem === 'destructive' ? 0 : -1" @click="dispatch('destructive')">{{ channelMenu.channel.kind === 'TEXT' ? 'Архивировать канал...' : 'Закрыть голосовой канал...' }}</button>
    </template>
  </div>
</template>