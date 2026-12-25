<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import ActionButton from '../shared/action_button/ActionButton.vue'
import AdminConfirmation from './AdminConfirmation.vue'
import ClosureStatus from './voice_closure/Status.vue'
import { createVoiceCloseEditor } from './voice_close_editor'
import { createChannelReadback } from './topology_readback'
import { createPendingProofFence } from './voice_close_proof_fence'
import type { TopologyCategory } from './topology_client'

const props = defineProps<{ accountId?: string; categories: TopologyCategory[]; revision: number; channelId?: string; topologyRefreshing?: boolean; admitReadback?: () => boolean }>()
const emit = defineEmits<{ changed: [] }>()
const localChannelId = ref('')
const selectedChannelId = computed({ get: () => props.channelId ?? localChannelId.value, set: (id: string) => { localChannelId.value = id } })
const confirmation = ref<{ ask: (message: string) => Promise<boolean>; cancel: () => boolean } | null>(null)
const statusNode = ref<HTMLElement | null>(null)
const errorNode = ref<HTMLElement | null>(null)
const form = ref<HTMLFormElement | null>(null)
// Issue #965 U18 B packet 2: the technical ADR-005 evidence is a native collapsed disclosure, so
// the primary display stays plain Russian and the technical wording survives only behind an
// accessible details — Tab reaches the summary, Enter/Space toggle natively and Escape closes it
// with the focus returned to the summary instead of losing it (the accepted packet-1 contract).
const technicalNode = ref<HTMLDetailsElement | null>(null)
function collapseTechnicalDetails(): void {
  const node = technicalNode.value
  if (!node?.open) return
  node.open = false
  node.querySelector<HTMLElement>('summary')?.focus()
}
const voiceChannels = computed(() => props.categories.flatMap(({ channels }) => channels).filter(({ kind }) => kind === 'VOICE'))
const selected = computed(() => voiceChannels.value.find(({ id }) => id === selectedChannelId.value))
async function confirmCurrentTarget(message: string, stillCurrent: () => boolean): Promise<boolean> {
  // The selected channel is part of the confirmed target, so it is watched explicitly alongside the
  // account, list and revision: a same-kind selection switch invalidates and cancels the confirmation
  // at the first flush — before the deferred dialog open can be confirmed — with zero mutations.
  const stopWatching = watch(() => [props.accountId, props.categories, props.revision, selectedChannelId.value], () => {
    if (!stillCurrent()) confirmation.value?.cancel()
  }, { deep: true })
  try { return await confirmation.value?.ask(message) ?? false }
  finally { stopWatching() }
}
const editor = createVoiceCloseEditor(() => ({ accountId: props.accountId, categories: props.categories, revision: props.revision, selectedChannelId: selectedChannelId.value }),
  () => emit('changed'), confirmCurrentTarget)
// The explicit «Проверить состояние» topology check reuses the accepted shared owner helper, so it
// shares one synchronous admission with the other readback owners: the editor pending ref is the
// admission authority, same-task duplicates are refused before the prop flush, and the phase-inspection
// endpoint stays an independent GET. The recorded control regains focus only when it actually held focus
// and the readback left it on the body; the still-closed pending control survives the readback, and a
// vanished owner or finalized channel skips the stale focus.
const { busy: readbackBusy, request: requestReadback } = createChannelReadback({
  topologyRefreshing: () => Boolean(props.topologyRefreshing),
  editorPending: () => editor.pending.value,
  selection: () => selectedChannelId.value,
  changed: () => emit('changed'),
  focusFallback: () => form.value?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? null,
  admitReadback: props.admitReadback,
})

// Issue #965 U18 B packet-2 follow-up (identity fence): the scoped measured inspection is
// display-only reconciliation input — the owned fence leaf retires the pending proof only while the
// measured channel and the account identity it was made under equal the displayed ones, so no stale
// proof crosses a room switch, an account switch or a late response. The leaf owns the measurement
// lifecycle; no second state machine, no new request, and only the measured phase retires the proof.
const leafChannelId = computed(() => editor.closingChannelId.value || selectedChannelId.value)
const { superseded: pendingProofSuperseded, onMeasured } = createPendingProofFence(() => editor.phase.value === 'pending', () => leafChannelId.value, () => props.accountId)

watch(voiceChannels, (channels) => {
  if (props.channelId !== undefined) return
  if (!channels.some(({ id }) => id === selectedChannelId.value)) selectedChannelId.value = channels[0]?.id ?? ''
}, { immediate: true })
watch(() => [props.accountId, props.categories, props.revision, selectedChannelId.value], editor.sync, { immediate: true })
// Issue #956 U15 B packet 2a review: the announcement focus is owned, not claimed — the command
// records whether it owned focus when the attempt started and moves focus to the announcement only
// when focus actually fell to the body (the disabled/removed control), never stealing a focus the
// user moved to an independent control.
let ownedFocus = false
async function submit(): Promise<void> { ownedFocus = form.value?.contains(document.activeElement) ?? false; await editor.close() }
async function announce(get: () => HTMLElement | null): Promise<void> {
  await nextTick()
  if (!ownedFocus || (document.activeElement && document.activeElement !== document.body)) return
  get()?.focus()
}
watch(editor.status, (message) => { if (message) void announce(() => statusNode.value) })
watch(editor.error, (message) => { if (message) void announce(() => errorNode.value) })
</script>

<template>
  <form ref="form" class="admin-topology-form admin-topology-form--rename" @submit.prevent="submit">
    <label v-if="props.channelId === undefined">Голосовой канал для закрытия
      <select v-model="selectedChannelId" :disabled="editor.pending.value || editor.needsRefresh.value || !voiceChannels.length" name="close-voice-channel">
        <option v-for="channel in voiceChannels" :key="channel.id" :value="channel.id">{{ channel.name }}{{ channel.admissionClosed ? ' · вход закрыт' : '' }}</option>
      </select>
    </label>
    <p class="admin-topology-kind">Сначала закрывается вход в канал. Сервер подтвердит отключение участников и окончательное удаление.</p>
    <details ref="technicalNode" class="admin-topology-technical" @keydown.esc="collapseTechnicalDetails">
      <summary>Технические сведения</summary>
      <p>Отзыв media-доступа в SFU и окончательное удаление подтвердит сервер; число отозванных leases не подтверждает отключение участников.</p>
    </details>
    <ActionButton type="submit" variant="destructive" :busy="editor.pending.value" :disabled="editor.pending.value || editor.needsRefresh.value || editor.blocked.value || !selected || selected.admissionClosed" label="Закрыть вход" busy-label="Закрываем вход…" />
    <ActionButton v-if="editor.needsRefresh.value || editor.phase.value === 'pending'" type="button" variant="secondary" :busy="readbackBusy" :disabled="readbackBusy" label="Проверить состояние" busy-label="Проверяем…" @click="requestReadback" />
    <p v-if="editor.status.value && !pendingProofSuperseded" ref="statusNode" class="admin-topology-status" :class="{ 'admin-topology-status--pending': editor.phase.value === 'pending' }" role="status" tabindex="-1">{{ editor.status.value }}</p>
    <p v-if="editor.error.value" ref="errorNode" class="admin-topology-error" role="alert" tabindex="-1">{{ editor.error.value }}</p>
    <AdminConfirmation ref="confirmation" id="voice-close-confirm" title="Подтверждение закрытия" confirm-label="Закрыть вход" />
    <ClosureStatus v-if="editor.phase.value !== 'idle'" :channel-id="leafChannelId" :account-id="accountId" @measured="onMeasured" />
  </form>
</template>

<style scoped>
/* Issue #965 U18 B packet 2: a pending mutation is not a success — the shared status class paints
   --gc-success, so the pending line is repainted with the neutral secondary token while the
   server-confirmed finalization keeps the success paint. */
.admin-topology-status--pending { color: var(--gc-text-secondary); }
.admin-topology-technical { min-width: 0; margin: 0; }
.admin-topology-technical > summary { min-height: var(--gc-size-control-sm); display: list-item; align-content: center; cursor: pointer; overflow-wrap: anywhere; }
.admin-topology-technical > summary:focus-visible { outline: 2px solid var(--gc-focus); outline-offset: 2px; }
.admin-topology-technical > p { margin: var(--gc-space-2) 0 0; overflow-wrap: anywhere; }
</style>
