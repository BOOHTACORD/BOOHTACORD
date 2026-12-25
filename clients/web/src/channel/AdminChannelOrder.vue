<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import ActionButton from '../shared/action_button/ActionButton.vue'
import { createChannelOrderEditor } from './channel_order_editor'
import { createChannelReadback } from './topology_readback'
import Comparison from './conflict_review/Comparison.vue'
import { restoreDecisionFocus } from './conflict_review/decision_focus'
import type { TopologyCategory } from './topology_client'

const props = defineProps<{ categories: TopologyCategory[]; revision: number; channelId?: string; topologyRefreshing?: boolean; admitReadback?: () => boolean }>()
const emit = defineEmits<{ changed: [] }>()
const localCategoryId = ref('')
const localChannelId = ref('')
const orderGroup = ref<HTMLElement | null>(null)
const selectedCategoryId = computed({
  get: () => props.channelId === undefined ? localCategoryId.value : props.categories.find(({ channels }) => channels.some(({ id }) => id === props.channelId))?.id ?? '',
  set: (id: string) => { localCategoryId.value = id },
})
const selectedChannelId = computed({ get: () => props.channelId ?? localChannelId.value, set: (id: string) => { localChannelId.value = id } })
const category = computed(() => props.categories.find(({ id }) => id === selectedCategoryId.value))
const channels = computed(() => [...(category.value?.channels ?? [])].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)))
const selected = computed(() => channels.value.find(({ id }) => id === selectedChannelId.value))
const editor = createChannelOrderEditor(() => ({ categories: props.categories, revision: props.revision, selectedCategoryId: selectedCategoryId.value, selectedChannelId: selectedChannelId.value }), () => emit('changed'))
function names(ids:string[]|null):string {return (ids ?? []).map(id=>channels.value.find(c=>c.id===id)?.name ?? 'Удалённый канал').join(' → ')}
function firstValidDirection(): HTMLElement | null {
  const buttons = orderGroup.value?.querySelectorAll<HTMLButtonElement>('button') ?? []
  return [...buttons].find(button => !button.hasAttribute('disabled')) ?? null
}
// The shared readback admission refuses same-task cross-owner duplicates before the prop flush,
// and the recorded trigger regains focus only when it actually held focus and the readback left
// the focus on the body: the successful disappearing retry hands the focus to the first valid
// direction, and the reviewed apply holds the comparison refresh disabled but never busy.
const { busy: readbackBusy, request: requestReadback, latch: latchReadback } = createChannelReadback({
  topologyRefreshing: () => Boolean(props.topologyRefreshing),
  editorPending: () => editor.pending.value,
  selection: () => selectedChannelId.value,
  changed: () => emit('changed'),
  focusFallback: firstValidDirection,
  admitReadback: props.admitReadback,
})

watch(() => props.categories, (categories) => {
  if (props.channelId !== undefined) return
  if (!categories.some(({ id }) => id === selectedCategoryId.value)) selectedCategoryId.value = categories.find(({ channels }) => channels.length)?.id ?? categories[0]?.id ?? ''
}, { immediate: true })
watch([() => props.categories, selectedCategoryId], () => {
  if (props.channelId !== undefined) return
  if (!channels.value.some(({ id }) => id === selectedChannelId.value)) selectedChannelId.value = channels.value[0]?.id ?? ''
}, { immediate: true })
watch(() => [props.categories, props.revision, selectedCategoryId.value], editor.sync, { immediate: true })
// The editor's pending ref stays the synchronous admission authority: canMove() refuses a
// same-task duplicate dispatch and the competing direction while a move is held, so the held PUT
// is never re-issued. focusedBefore records the direction button that actually held focus at
// admission; the pending-disabled buttons drop focus to the body and the release hands it back
// after the flush only when it still fell to the body, the button is connected and it is enabled
// again — the successful or readback-disabled trigger is skipped and an independent focus is
// never stolen from.
let focusedBefore: HTMLElement | null = null
async function moveChannel(direction: -1 | 1): Promise<void> {
  if (!editor.canMove(direction)) return
  const active = document.activeElement
  focusedBefore = active instanceof HTMLElement && orderGroup.value?.contains(active) ? active : null
  await editor.move(direction)
  const target = focusedBefore
  focusedBefore = null
  if (!target) return
  await nextTick()
  if (document.activeElement !== document.body || !target.isConnected || target.hasAttribute('disabled')) return
  target.focus()
}

// The reviewed decision pair: a successful apply hands its disappearing trigger to the shared
// readback latch and the release falls back to the first valid direction, while a failed apply
// keeps the review and returns the focus only when it fell to the body. The discard never
// mutates: it closes the review and returns the focus to the first valid direction only when
// the review actually owned the focus.
async function applyReviewed(event?: MouseEvent): Promise<void> {
  const selection = selectedChannelId.value
  const trigger = event && document.activeElement === event.currentTarget ? event.currentTarget as HTMLElement : null
  const admitted = await editor.applyReviewed()
  if (selectedChannelId.value !== selection) return
  if (admitted && editor.needsRefresh.value) { latchReadback(trigger, selection, trigger !== null); return }
  await restoreDecisionFocus(() => trigger)
}
function discardReview(): void {
  const active = document.activeElement
  const owned = active instanceof HTMLElement && Boolean(active.closest('.admin-conflict-review'))
  editor.discard()
  if (!owned) return
  void restoreDecisionFocus(firstValidDirection)
}
</script>

<template>
  <div class="admin-channel-order admin-topology-form admin-topology-form--rename">
    <label v-if="props.channelId === undefined">Порядок в разделе
      <select v-model="selectedCategoryId" :disabled="editor.pending.value || editor.needsRefresh.value || !categories.length" name="order-category">
        <option v-for="item in categories" :key="item.id" :value="item.id">{{ item.name }}</option>
      </select>
    </label>
    <label v-if="props.channelId === undefined">Канал
      <select v-model="selectedChannelId" :disabled="editor.pending.value || editor.needsRefresh.value || !channels.length" name="order-channel">
        <option v-for="item in channels" :key="item.id" :value="item.id">{{ item.name }}</option>
      </select>
    </label>
    <div ref="orderGroup" class="admin-category-order" role="group" aria-label="Порядок каналов">
      <ActionButton type="button" variant="secondary" :busy="editor.movingDirection.value === -1" :disabled="!editor.canMove(-1)" :aria-label="`Переместить канал «${selected?.name ?? ''}» выше`" label="Выше" busy-label="Перемещаем…" @click="moveChannel(-1)" />
      <ActionButton type="button" variant="secondary" :busy="editor.movingDirection.value === 1" :disabled="!editor.canMove(1)" :aria-label="`Переместить канал «${selected?.name ?? ''}» ниже`" label="Ниже" busy-label="Перемещаем…" @click="moveChannel(1)" />
    </div>
    <p class="admin-topology-kind">Порядок изменится после ответа сервера и обновления списка.</p>
    <Comparison v-if="editor.conflict.value" :before="names(editor.review.before.value)" :current="editor.review.current.value ? names(editor.review.current.value) : null" :proposed="names(editor.review.proposed.value)" :ready="editor.review.ready(revision)" :busy="editor.pending.value" :apply-busy="editor.pending.value && editor.movingDirection.value === null" :refresh-busy="readbackBusy" :refresh-disabled="readbackBusy || editor.pending.value" @apply="applyReviewed" @discard="discardReview" @refresh="requestReadback" />
    <ActionButton v-if="editor.needsRefresh.value" type="button" variant="secondary" :busy="readbackBusy" :disabled="readbackBusy" label="Повторить обновление списка" busy-label="Обновляем…" @click="requestReadback" />
    <p v-if="editor.status.value" class="admin-topology-status" aria-live="polite">{{ editor.status.value }}</p>
    <p v-if="editor.error.value" class="admin-topology-error" role="alert">{{ editor.error.value }}</p>
  </div>
</template>
