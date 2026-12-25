<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { validCodePointLength } from '../validation/unicode_limits/unicode_limits'
import { createChannel } from './admin_topology_client'
import { requestFailureMessage } from '../request_feedback'
import ActionButton from '../shared/action_button/ActionButton.vue'
import type { ChannelKind, TopologyCategory } from './topology_client'

const props = defineProps<{ categories: TopologyCategory[]; categoryId: string }>()
const emit = defineEmits<{ changed: [] }>()
const selected = computed(() => props.categories.find(({ id }) => id === props.categoryId))
const channelName = ref('')
const channelKind = ref<ChannelKind>('VOICE')
const pending = ref(false)
const error = ref<string | null>(null)
const status = ref<string | null>(null)
const form = ref<HTMLFormElement | null>(null)
// The pending ref is the synchronous admission authority: it is set before the first await, so a
// same-task duplicate native submit never re-issues the held POST. focusedBefore records the form
// control that actually held focus at admission: while the draft input is pending-disabled the
// browser drops focus to the body, and the release hands the focus back to that control only when
// it still fell to the body, so an independently focused target is never stolen from.
let focusedBefore: HTMLElement | null = null

async function submit(): Promise<void> {
  if (pending.value) return
  error.value = null
  status.value = null
  if (!selected.value) { error.value = 'Сначала выберите раздел.'; return }
  if (!channelName.value.trim() || !validCodePointLength(channelName.value, 1, 80)) {
    error.value = 'Введите имя канала до 80 символов.'
    return
  }
  const active = document.activeElement
  focusedBefore = active instanceof HTMLElement && form.value?.contains(active) ? active : null
  pending.value = true
  try {
    await createChannel(selected.value.id, { name: channelName.value, kind: channelKind.value })
    channelName.value = ''
    status.value = 'Канал создан. Топология обновляется.'
    emit('changed')
  } catch (cause) { error.value = requestFailureMessage(cause, 'Не удалось создать канал.') }
  finally {
    pending.value = false
    const target = focusedBefore
    focusedBefore = null
    if (!target) return
    await nextTick()
    if (document.activeElement !== document.body || !target.isConnected || target.hasAttribute('disabled')) return
    target.focus()
  }
}
</script>

<template>
  <form ref="form" class="admin-topology-form admin-topology-form--channel" @submit.prevent="submit">
    <h4>Добавить канал в «{{ selected?.name ?? 'раздел' }}»</h4>
    <label>Новый канал<input v-model="channelName" :disabled="pending || !selected" name="channel-name" required :aria-invalid="error ? 'true' : undefined" :aria-describedby="error ? 'admin-topology-error' : undefined"></label>
    <label>Тип канала<select v-model="channelKind" :disabled="pending || !selected" name="channel-kind">
      <option value="VOICE">Голосовой</option><option value="TEXT">Текстовый</option>
    </select></label>
    <ActionButton type="submit" variant="primary" :busy="pending" :disabled="pending || !selected" label="Создать канал" busy-label="Создаём…" />
    <p v-if="status" class="admin-topology-status" aria-live="polite">{{ status }}</p>
    <p v-if="error" id="admin-topology-error" class="admin-topology-error" role="alert">{{ error }}</p>
  </form>
</template>