<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import ActionButton from '../shared/action_button/ActionButton.vue'
import { createChannelMoveEditor } from './channel_move_editor'
import { createChannelReadback } from './topology_readback'
import type { TopologyCategory } from './topology_client'

const props = defineProps<{ categories: TopologyCategory[]; revision: number; channelId?: string; topologyRefreshing?: boolean; admitReadback?: () => boolean }>()
const emit = defineEmits<{ changed: [] }>()
const localChannelId = ref('')
const selectedChannelId = computed({ get: () => props.channelId ?? localChannelId.value, set: (id: string) => { localChannelId.value = id } })
const selected = computed(() => props.categories.flatMap(({ channels }) => channels).find(({ id }) => id === selectedChannelId.value))
const editor = createChannelMoveEditor(() => ({ categories: props.categories, revision: props.revision, selectedChannelId: selectedChannelId.value }), () => emit('changed'))
const form = ref<HTMLFormElement | null>(null)
const targetSelect = ref<HTMLSelectElement | null>(null)
// The editor's pending ref stays the synchronous admission authority: canMove() refuses a
// same-task duplicate submit while it is set, so the held PATCH is never re-issued. The shared
// readback admission refuses same-task cross-owner duplicates before the prop flush, and a
// recorded trigger regains focus only when it actually held focus and the readback left the
// focus on the body: the successful disappearing retry hands the focus to the retained move
// destination instead of the body, and an independent focus is never stolen from.
const { busy: readbackBusy, request: requestReadback } = createChannelReadback({
  topologyRefreshing: () => Boolean(props.topologyRefreshing),
  editorPending: () => editor.pending.value,
  selection: () => selectedChannelId.value,
  changed: () => emit('changed'),
  focusFallback: () => targetSelect.value,
  admitReadback: props.admitReadback,
})
let focusedBefore: HTMLElement | null = null

watch(() => props.categories, (categories) => {
  if (props.channelId !== undefined) return
  if (!categories.some(({ channels }) => channels.some(({ id }) => id === selectedChannelId.value))) {
    selectedChannelId.value = categories.flatMap(({ channels }) => channels)[0]?.id ?? ''
  }
}, { immediate: true })
watch(() => [props.categories, props.revision, selectedChannelId.value], editor.sync, { immediate: true })
function changeTarget(event: Event): void { editor.setTargetCategoryId((event.target as HTMLSelectElement).value) }

async function submitMove(): Promise<void> {
  if (editor.pending.value) return
  const active = document.activeElement
  focusedBefore = active instanceof HTMLElement && form.value?.contains(active) ? active : null
  await editor.move()
  const target = focusedBefore
  focusedBefore = null
  if (!target) return
  await nextTick()
  if (document.activeElement !== document.body || !target.isConnected || target.hasAttribute('disabled')) return
  target.focus()
}
</script>

<template>
  <form ref="form" class="admin-topology-form admin-topology-form--rename" @submit.prevent="submitMove">
    <label v-if="props.channelId === undefined">Перенести канал
      <select v-model="selectedChannelId" :disabled="editor.pending.value || editor.needsRefresh.value || !selected" name="move-channel">
        <optgroup v-for="category in categories" :key="category.id" :label="category.name">
          <option v-for="channel in category.channels" :key="channel.id" :value="channel.id">{{ channel.name }}</option>
        </optgroup>
      </select>
    </label>
    <label>В раздел
      <select ref="targetSelect" :value="editor.targetCategoryId.value" :disabled="editor.pending.value || editor.needsRefresh.value || !selected" name="target-category" @change="changeTarget">
        <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option>
      </select>
    </label>
    <ActionButton type="submit" variant="primary" :busy="editor.pending.value" :disabled="!editor.canMove()" label="Перенести канал" busy-label="Переносим…" />
    <p v-if="selected" class="admin-topology-kind">Канал останется {{ selected.kind === 'VOICE' ? 'голосовым' : 'текстовым' }}. Изменится только его раздел.</p>
    <ActionButton v-if="editor.needsRefresh.value" type="button" variant="secondary" :busy="readbackBusy" :disabled="readbackBusy" label="Повторить обновление списка" busy-label="Обновляем…" @click="requestReadback" />
    <p v-if="editor.status.value" class="admin-topology-status" aria-live="polite">{{ editor.status.value }}</p>
    <p v-if="editor.error.value" class="admin-topology-error" role="alert">{{ editor.error.value }}</p>
  </form>
</template>
