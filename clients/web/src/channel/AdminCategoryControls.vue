<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { validCodePointLength } from '../validation/unicode_limits/unicode_limits'

import { createCategory } from './admin_topology_client'
import { createCategoryCommandState } from './category_command_state'
import { createCategoryDeleteCommand } from './category_delete_command'
import { requestFailureMessage } from '../request_feedback'
import ActionButton from '../shared/action_button/ActionButton.vue'
import AdminConfirmation from './AdminConfirmation.vue'
import { createCategoryEditor } from './category_editor'
import type { TopologyCategory } from './topology_client'

const props = defineProps<{ accountId?: string; categories: TopologyCategory[]; revision: number; selectedCategoryId: string; embedded?: boolean; topologyRefreshing?: boolean }>()
const emit = defineEmits<{ changed: []; 'update:selectedCategoryId': [id: string] }>()
const selected = computed(() => props.categories.find(({ id }) => id === props.selectedCategoryId))
const editor = createCategoryEditor(() => ({ categories: props.categories, revision: props.revision, selectedCategoryId: props.selectedCategoryId }), () => emit('changed'))
const confirmation = ref<{ ask: (message: string) => Promise<boolean>; cancel: () => boolean } | null>(null)
const { busy, creating, localError, localStatus, mutating, newName, resetFeedback } = createCategoryCommandState(editor)
const { confirming, remove } = createCategoryDeleteCommand({ snapshot: () => ({ accountId: props.accountId, categories: props.categories, revision: props.revision, selectedCategoryId: props.selectedCategoryId }), selected: () => selected.value, busy: () => busy.value, mutating, localError, localStatus, resetFeedback, changed: () => emit('changed'), confirmation: () => confirmation.value })
// The explicit readback retry keeps its own synchronous admission beside the passed store loading:
// the owner-local pending ref is set before the first await, so a same-task double click or synthetic
// event and any click during the automatic or explicit GET are refused before the prop flush and the
// store's in-flight/pending drain never queues a tail read from user duplicates. The rendered pending
// combines both for truthful busy; the failed GET or the successful readback releases it (the prop
// cycle, or the next tick when a synchronous parent fixture passes no loading), and the focus return
// mirrors the save pattern: a removed trigger hands focus to the retained rename draft, a retained
// trigger gets it back, and an independently focused target is never stolen from.
const renameInput = ref<HTMLInputElement | null>(null)
const retryPending = ref(false)
const retryBusy = computed(() => retryPending.value || Boolean(props.topologyRefreshing))
let retryTrigger: HTMLElement | null = null, retryHadFocus = false
watch(() => props.topologyRefreshing, (refreshing, previous) => { if (previous && !refreshing) releaseRetry() })
function retryRefresh(event: MouseEvent): void {
  if (retryPending.value || props.topologyRefreshing) return
  retryPending.value = true; retryTrigger = event.currentTarget as HTMLElement; retryHadFocus = document.activeElement === retryTrigger
  emit('changed')
  void nextTick(() => { if (!props.topologyRefreshing) releaseRetry() })
}
async function releaseRetry(): Promise<void> {
  if (!retryPending.value) return
  retryPending.value = false
  const trigger = retryTrigger; retryTrigger = null
  await nextTick()
  if (!retryHadFocus || (document.activeElement !== document.body && document.activeElement !== trigger)) return
  retryHadFocus = false
  if (trigger?.isConnected) { trigger.focus() } else { renameInput.value?.focus() }
}
const errorNode = ref<HTMLElement | null>(null)
const statusNode = ref<HTMLElement | null>(null)
const errorText = computed(() => editor.error.value ?? localError.value)
const statusText = computed(() => editor.status.value ?? localStatus.value)

watch(() => [props.categories, props.revision, props.selectedCategoryId], editor.sync, { immediate: true })
watch(() => props.accountId, (accountId, previous) => { if (accountId !== previous) confirmation.value?.cancel() })
watch(errorText, async (message) => { if (message) { await nextTick(); errorNode.value?.focus() } })
watch(statusText, async (message) => { if (message) { await nextTick(); statusNode.value?.focus() } })

function changeSelection(event: Event): void { emit('update:selectedCategoryId', (event.target as HTMLSelectElement).value) }
function changeRename(event: Event): void { editor.setRenameDraft((event.target as HTMLInputElement).value) }
async function rename(): Promise<void> {
  if (busy.value || confirming.value || editor.renaming.value || !selected.value) return
  resetFeedback()
  await editor.rename()
}
function move(direction: -1 | 1): void {
  if (busy.value || confirming.value) return
  resetFeedback()
  void editor.move(direction)
}

async function create(): Promise<void> {
  if (busy.value || confirming.value) return
  resetFeedback()
  if (!newName.value.trim() || !validCodePointLength(newName.value, 1, 80)) { localError.value = 'Введите название раздела до 80 символов.'; return }
  creating.value = true
  try {
    const category = await createCategory({ name: newName.value })
    newName.value = ''
    emit('update:selectedCategoryId', category.id)
    localStatus.value = 'Раздел создан. Обновляем список.'
    emit('changed')
  } catch (cause) { localError.value = requestFailureMessage(cause, 'Не удалось создать раздел.') }
  finally { creating.value = false }
}
</script>

<template>
  <div class="admin-category-controls">
    <AdminConfirmation ref="confirmation" id="admin-category-delete-confirm" title="Удалить раздел" confirm-label="Удалить раздел" />
    <form class="admin-topology-form" @submit.prevent="create">
      <label>Новый раздел<input v-model="newName" :disabled="busy" name="category-name" required :aria-describedby="editor.error.value || localError ? 'category-error' : undefined"></label>
      <ActionButton type="submit" variant="primary" :busy="creating" :disabled="busy" label="Создать раздел" busy-label="Создаём…" />
    </form>
    <form class="admin-topology-form admin-topology-form--rename" @submit.prevent="rename">
      <label v-if="!embedded">Раздел
        <select :value="selectedCategoryId" :disabled="busy || !categories.length" name="edit-category" @change="changeSelection">
          <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option>
        </select>
      </label>
      <label>Новое название раздела
        <input ref="renameInput" :value="editor.renameDraft.value" :disabled="busy || !selected" name="rename-category" required :aria-describedby="editor.error.value || localError ? 'category-error' : undefined" @input="changeRename">
      </label>
      <ActionButton type="submit" variant="primary" :busy="editor.renaming.value" :disabled="busy || !selected" label="Переименовать раздел" busy-label="Переименовываем…" />
    </form>
    <div class="admin-category-order" role="group" aria-label="Порядок разделов">
      <ActionButton type="button" variant="secondary" :busy="editor.movingDirection.value === -1" :disabled="busy || !editor.canMove(-1)" :aria-label="`Переместить раздел «${selected?.name ?? ''}» выше`" label="Выше" busy-label="Перемещаем…" @click="move(-1)" />
      <ActionButton type="button" variant="secondary" :busy="editor.movingDirection.value === 1" :disabled="busy || !editor.canMove(1)" :aria-label="`Переместить раздел «${selected?.name ?? ''}» ниже`" label="Ниже" busy-label="Перемещаем…" @click="move(1)" />
    </div>
    <ActionButton type="button" variant="destructive" :busy="mutating" :disabled="busy || !selected || selected.channels.length > 0" label="Удалить пустой раздел" busy-label="Удаляем…" @click="remove" />
    <ActionButton v-if="editor.needsRefresh.value" type="button" variant="secondary" :busy="retryBusy" :disabled="retryBusy" label="Повторить обновление списка" busy-label="Обновляем…" @click="retryRefresh" />
    <p v-show="statusText" id="category-status" ref="statusNode" class="admin-topology-status" role="status" tabindex="-1">{{ statusText }}</p>
    <p v-show="errorText" id="category-error" ref="errorNode" class="admin-topology-error" role="alert" tabindex="-1">{{ errorText }}</p>
  </div>
</template>
