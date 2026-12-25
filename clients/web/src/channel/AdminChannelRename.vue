<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import ActionButton from '../shared/action_button/ActionButton.vue'
import { createChannelRenameEditor } from './channel_rename_editor'
import { createChannelReadback } from './topology_readback'
import Comparison from './conflict_review/Comparison.vue'
import { restoreDecisionFocus } from './conflict_review/decision_focus'
import type { TopologyCategory } from './topology_client'

const props = defineProps<{ categories: TopologyCategory[]; revision: number; channelId?: string; topologyRefreshing?: boolean; admitReadback?: () => boolean }>()
const emit = defineEmits<{ changed: [] }>()
const localChannelId = ref('')
const selectedChannelId = computed({ get: () => props.channelId ?? localChannelId.value, set: (id: string) => { localChannelId.value = id } })
const selected = computed(() => props.categories.flatMap(({ channels }) => channels).find(({ id }) => id === selectedChannelId.value))
const editor = createChannelRenameEditor(() => ({ categories: props.categories, revision: props.revision, selectedChannelId: selectedChannelId.value }), () => emit('changed'))
const form = ref<HTMLFormElement | null>(null)
const renameInput = ref<HTMLInputElement | null>(null)
// The editor's pending ref and the actual store refresh share one synchronous owner admission:
// the shared admission refuses same-task cross-owner duplicates before the prop flush, so only the
// admitted owner emits the single explicit GET and both render disabled while any readback is
// held; a held owner mutation refuses a new readback the same way. A recorded trigger regains
// focus only when it actually held focus and the readback left the focus on the body, so an
// independently focused target is never stolen from.
const { busy: readbackBusy, request: requestReadback, latch: latchReadback } = createChannelReadback({
  topologyRefreshing: () => Boolean(props.topologyRefreshing),
  editorPending: () => editor.pending.value,
  selection: () => selectedChannelId.value,
  changed: () => emit('changed'),
  focusFallback: () => renameInput.value,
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

function changeDraft(event: Event): void { editor.setDraft((event.target as HTMLInputElement).value) }

async function submitRename(): Promise<void> {
  if (editor.pending.value) return
  const active = document.activeElement
  focusedBefore = active instanceof HTMLElement && form.value?.contains(active) ? active : null
  const selection = selectedChannelId.value
  const admitted = await editor.rename()
  const target = focusedBefore
  focusedBefore = null
  if (admitted && editor.needsRefresh.value) {
    // The successful rename's automatic readback is the next held GET: the handoff waits for that
    // readback to settle instead of refocusing a control the readback is about to disable.
    latchReadback(target, selection, target !== null)
    return
  }
  if (!target) return
  await nextTick()
  if (document.activeElement !== document.body || !target.isConnected || target.hasAttribute('disabled')) return
  target.focus()
}

// The reviewed decision pair: a successful apply hands its disappearing trigger to the shared
// readback latch and the release falls back to the retained rename input, while a failed apply
// keeps the review and draft and returns the focus only when it fell to the body. The discard
// never mutates: it closes the review and returns the focus to the rename input only when the
// review actually owned the focus. The decision captures the selection and the proven apply
// trigger before the first await, so a selection change during the held mutation never latches
// the new identity or restores the stale decision focus.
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
  void restoreDecisionFocus(() => renameInput.value)
}
</script>

<template>
  <form ref="form" class="admin-topology-form admin-topology-form--rename" @submit.prevent="submitRename">
    <label v-if="props.channelId === undefined">Канал
      <select v-model="selectedChannelId" :disabled="editor.pending.value || editor.needsRefresh.value || !selected" name="rename-channel">
        <optgroup v-for="category in categories" :key="category.id" :label="category.name">
          <option v-for="channel in category.channels" :key="channel.id" :value="channel.id">{{ channel.name }}</option>
        </optgroup>
      </select>
    </label>
    <label>Новое имя канала
      <input ref="renameInput" :value="editor.draft.value" :disabled="editor.pending.value || editor.needsRefresh.value || !selected" name="channel-new-name" required :aria-describedby="editor.error.value ? 'channel-rename-error' : undefined" @input="changeDraft">
    </label>
    <ActionButton type="submit" variant="primary" :busy="editor.renaming.value" :disabled="editor.pending.value || editor.needsRefresh.value || editor.conflict.value || !selected" label="Переименовать канал" busy-label="Сохраняем…" />
    <Comparison v-if="editor.conflict.value" :before="editor.review.before.value ?? ''" :current="editor.review.current.value" :proposed="editor.draft.value" :ready="editor.review.ready(revision)" :busy="editor.pending.value" :apply-busy="editor.pending.value && !editor.renaming.value" :refresh-busy="readbackBusy" :refresh-disabled="readbackBusy || editor.pending.value" @apply="applyReviewed" @discard="discardReview" @refresh="requestReadback" />
    <p v-if="selected" class="admin-topology-kind">Тип: {{ selected.kind === 'VOICE' ? 'голосовой' : 'текстовый' }}. Переименование не меняет тип и подключение.</p>
    <ActionButton v-if="editor.needsRefresh.value" type="button" variant="secondary" :busy="readbackBusy" :disabled="readbackBusy" label="Повторить обновление списка" busy-label="Обновляем…" @click="requestReadback" />
    <p v-if="editor.status.value" class="admin-topology-status" aria-live="polite">{{ editor.status.value }}</p>
    <p v-if="editor.error.value" id="channel-rename-error" class="admin-topology-error" role="alert">{{ editor.error.value }}</p>
  </form>
</template>
