<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { dismissActionHint } from '../../shared/action_hint/directive'
import type { PermissionValues } from '../../authorization/permission_keys'
import { usePermissionStore } from '../../authorization/permission_store'
import { validCodePointLength } from '../../validation/unicode_limits/unicode_limits'
import type { ChannelTopology, TopologyCategory, TopologyChannel, ChannelKind } from '../topology_client'
import type { VoiceRoomRoster } from '../../voice/voice_roster_client'
import type { VoiceNavigationPresence } from '../voice_navigation_presence'
import type { ParticipantMenuAnchor } from '../../voice/participant_menu/anchor'
import ChannelNavigation from '../ChannelNavigation.vue'
import AdminConfirmation from '../AdminConfirmation.vue'
import ActionButton from '../../shared/action_button/ActionButton.vue'
import DialogShell from '../../shared/dialog_shell/DialogShell.vue'
import TextField from '../../shared/text_field/TextField.vue'
import { containModalTab } from '../../accessibility/modal_tab_focus'
import { categoryActions, channelActions } from './action_resolver'
import { confirmedTargetIsCurrent } from './confirmed_target'
import { createTopologyCreateFeedback, type CreateAttempt } from './topology_create_feedback'
import { createTopologyRemoveFeedback, removePrompt, type RemoveAttempt, type RemoveGate } from './topology_remove_feedback'

const props = defineProps<{ accountId: string; activeVoiceChannelId?: string; selectedChannelId?: string; topology: ChannelTopology; permissions: PermissionValues; voicePresence: VoiceNavigationPresence | null; voiceRosters?: VoiceRoomRoster[] | null }>()
// The active voice-tree entries (issue #963 U09 B, Web packet 6) cross this wrapper unchanged: it
// forwards the navigation edge's participant-menu/profile intents to the composition root, which
// owns the single accepted owner and the surface's presentation (issue #963 U09 B packet 6 views:
// the entries stay available in every view, so no mount-state prop crosses this wrapper).
// No second authorization lives here.
const emit = defineEmits<{ select: [channel: TopologyChannel]; changed: []; participantMenu: [accountID: string, anchor: ParticipantMenuAnchor]; participantProfile: [accountID: string, initiator: HTMLElement, previewChannel?: string] }>()
const permissionStore = usePermissionStore()
const open = ref(false); const name = ref(''); const kind = ref<'CATEGORY' | ChannelKind>('TEXT'); const categoryId = ref('')
const busy = ref(false); const error = ref(''); const status = ref(''); const nameInput = ref<{ focus: () => void } | null>(null)
const dialogForm = ref<HTMLFormElement | null>(null); const opener = ref<HTMLElement | null>(null)
const confirmation = ref<{ ask: (message: string) => Promise<boolean>; cancel: () => void } | null>(null); const confirmationLabel = ref('Подтвердить'); const confirming = ref(false)
function id(): string { return crypto.randomUUID() }
const create = createTopologyCreateFeedback({ changed: () => emit('changed'), done: (message) => { status.value = message; close(true) }, refreshPermissions: () => { void permissionStore.refresh() }, newNonce: id })
const removeFeedback = createTopologyRemoveFeedback({ changed: () => emit('changed'), done: (message) => { status.value = message }, refreshPermissions: () => { void permissionStore.refresh() }, newNonce: id })
const createGate = computed(() => create.gateFor(props.accountId, kind.value, categoryId.value, name.value)); const removeGates = computed(() => removeFeedback.gatesFor(props.accountId))
function permittedKinds(): Array<'CATEGORY' | ChannelKind> {
  return [props.permissions['category.create'] && 'CATEGORY', props.permissions['channel.text.create'] && 'TEXT', props.permissions['channel.voice.create'] && 'VOICE'].filter(Boolean) as Array<'CATEGORY' | ChannelKind>
}
function begin(category?: TopologyCategory): void {
  opener.value = document.activeElement instanceof HTMLElement ? document.activeElement : null; create.bump()
  dismissActionHint(opener.value)
  const available = permittedKinds(); kind.value = category ? (available.includes('TEXT') ? 'TEXT' : 'VOICE') : available[0] ?? 'CATEGORY'
  categoryId.value = category?.id ?? props.topology.categories[0]?.id ?? ''; name.value = ''; error.value = ''; status.value = ''; open.value = true
  void nextTick(() => nameInput.value?.focus())
}
function changedIntent(): void { create.bump(); error.value = ''; status.value = '' }
function chooseKind(value: 'CATEGORY' | ChannelKind): void { kind.value = value; changedIntent() }
function categoryLabel(value: string): string { const name = value.toLocaleLowerCase('ru'); return name.charAt(0).toLocaleUpperCase('ru') + name.slice(1) }
function close(force = false): void { if (busy.value && !force) return; create.bump(); open.value = false; void nextTick(() => opener.value?.focus()) }
watch(() => props.accountId, (accountId, previousAccountId) => {
  if (accountId === previousAccountId) return
  const hadCreateDialog = open.value; const hadConfirmation = confirmation.value?.cancel() ?? false; create.bump(); removeFeedback.bump()
  if (hadCreateDialog) close(true); if (hadCreateDialog || hadConfirmation) { status.value = ''; error.value = 'Учетная запись изменилась. Диалог закрыт.' } else { status.value = ''; error.value = '' }
})
// Packet 3b review: the selection is a real context dimension — a late outcome of a moved context never presents into the new one, a settled presentation never follows the move, and any move cancels a held destructive confirmation so only a fresh explicit confirmation of the current context can dispatch; the leaf's per-account origin gates are retained.
watch(() => props.selectedChannelId, (selectedChannelId, previousSelectedChannelId) => { if (selectedChannelId === previousSelectedChannelId) return; removeFeedback.bump(); status.value = ''; error.value = ''; confirmation.value?.cancel() })
async function submit(): Promise<void> {
  if (busy.value || createGate.value) return
  if (!name.value.trim() || !validCodePointLength(name.value, 1, 80)) { error.value = 'Введите имя до 80 символов.'; return }
  if (kind.value !== 'CATEGORY' && !categoryId.value) { error.value = 'Сначала создайте раздел.'; return }
  if (!permittedKinds().includes(kind.value)) { error.value = 'Недостаточно прав для выбранного типа.'; return }
  const attempt = create.admit(props.accountId, kind.value, categoryId.value, name.value); const current = create.fence(); busy.value = true; error.value = ''; await nextTick(() => { if (current()) dialogForm.value?.focus() })
  try { if (open.value && current() && create.sameIntent(attempt, props.accountId, kind.value, categoryId.value, name.value)) await create.run(attempt) } finally { busy.value = false; if (open.value && current()) await nextTick(() => nameInput.value?.focus()) }
}
// The explicit recovery path for an unconfirmed create: «Проверить результат команды» reads the
// actor's own receipt, «Повторить ту же команду» re-issues the identical admitted attempt (same nonce). The replay control renders only once the permit is set: the shared secondary button has no disabled styling, so a locked control would look identical to an enabled one and offer a forbidden replay.
async function resolveOutcome(action: (attempt: CreateAttempt) => Promise<void>): Promise<void> {
  const gate = createGate.value; if (!gate || busy.value) return
  busy.value = true; try { await action(gate.attempt) } finally { busy.value = false; if (open.value) await nextTick(() => nameInput.value?.focus()) }
}
const STALE = 'Структура изменилась. Действие не выполнено; обновите список и подтвердите его ещё раз.'
function liveRemoveTarget(targetId: string): TopologyCategory | TopologyChannel | null { return props.topology.categories.find((category) => category.id === targetId) ?? props.topology.categories.flatMap(({ channels }) => channels).find((channel) => channel.id === targetId) ?? null }
function removeAllowedFor(attempt: RemoveAttempt): boolean { const current = liveRemoveTarget(attempt.targetId); if (!current || ('kind' in current ? current.kind : 'CATEGORY') !== attempt.kind) return false; return 'channels' in current ? categoryActions(props.permissions, current.channels.length === 0).delete : channelActions(props.permissions, current.kind).delete }
// The shared destructive admission: one synchronous confirming guard so a duplicate trigger can never touch the held dialog's label, the immutable confirmed tuple (actor/target/name/revision/selection/kind/nonce admitted before the deferred work), a deep-watch cancel while the confirmation is held, and the dispatch itself — the captured tuple, fresh target/account/revision, current per-kind permission/eligibility, the selection context and busy are reverified in the same synchronous continuation that starts the request, so no promise hop can let a moved context or a competing command issue a stale destructive request.
async function confirmRemoveFlow(message: string, label: string, target: TopologyCategory | TopologyChannel, dispatch: (attempt: RemoveAttempt, revision: number) => Promise<void>): Promise<void> {
  if (confirming.value || busy.value) return
  confirming.value = true; const attempt = removeFeedback.admit(props.accountId, 'kind' in target ? target.kind : 'CATEGORY', target.id, target.name); const confirmedRevision = props.topology.revision; const confirmedTarget = { ...target }; const confirmedSelection = props.selectedChannelId
  confirmationLabel.value = label
  const stopWatchingTarget = watch(() => [props.topology, props.permissions, props.accountId], () => { if (props.accountId !== attempt.accountId || !confirmedTargetIsCurrent(props.topology, confirmedTarget, confirmedRevision) || !removeAllowedFor(attempt)) confirmation.value?.cancel() }, { deep: true })
  let confirmed = false
  try { confirmed = !!(await confirmation.value?.ask(message)) } finally { stopWatchingTarget(); confirming.value = false }
  if (props.accountId !== attempt.accountId) return
  if (!confirmedTargetIsCurrent(props.topology, confirmedTarget, confirmedRevision)) { error.value = STALE; emit('changed'); return }
  if (!confirmed || !removeAllowedFor(attempt)) return
  if (busy.value || props.selectedChannelId !== confirmedSelection) return
  busy.value = true; try { await dispatch(attempt, confirmedRevision) } finally { busy.value = false }
}
async function triggerRemove(target: TopologyCategory | TopologyChannel): Promise<void> {
  const removeKind = 'kind' in target ? target.kind : 'CATEGORY'
  if (removeFeedback.gateFor(props.accountId, removeKind, target.id)) return
  const prompt = removePrompt(removeKind)
  await confirmRemoveFlow(`${prompt.label} «${target.name}»? ${prompt.outcome} Это действие нельзя отменить.`, prompt.label, target, removeFeedback.run)
}
async function replayRemove(gate: RemoveGate): Promise<void> {
  if (gate.attempt.accountId !== props.accountId) return; const target = liveRemoveTarget(gate.attempt.targetId)
  if (!target) { error.value = STALE; emit('changed'); return }
  if (!removeAllowedFor(gate.attempt)) return
  await confirmRemoveFlow(`Повторить команду для «${gate.attempt.targetName}»? Результат предыдущей попытки не подтверждён — сервер выполнит её ровно один раз. Это действие нельзя отменить.`, 'Повторить', target, removeFeedback.replay)
}
async function resolveRemove(attempt: RemoveAttempt, action: (attempt: RemoveAttempt) => Promise<void>): Promise<void> { if (busy.value) return; busy.value = true; try { await action(attempt) } finally { busy.value = false } }
</script>

<template>
  <p v-if="status" class="topology-action-status" aria-live="polite">{{ status }}</p><p v-if="error && !open" class="topology-action-error" role="alert">{{ error }}</p><p v-if="removeFeedback.error.value" class="topology-remove-error" role="alert">{{ removeFeedback.error.value }}</p>
  <div v-if="removeGates.length" class="topology-remove-recovery"><div v-for="gate in removeGates" :key="gate.attempt.kind + gate.attempt.targetId" class="topology-remove-gate"><ActionButton type="button" variant="secondary" :busy="busy" :label="`Проверить результат команды: «${gate.attempt.targetName}»`" @click="resolveRemove(gate.attempt, removeFeedback.check)" /><ActionButton v-if="gate.replayPermitted && removeAllowedFor(gate.attempt)" type="button" variant="secondary" :busy="busy" :label="`Повторить ту же команду: «${gate.attempt.targetName}»`" @click="replayRemove(gate)" /></div></div>
  <ChannelNavigation :account-id="accountId" :active-voice-channel-id="activeVoiceChannelId" :selected-channel-id="selectedChannelId" :topology="topology" :permissions="permissions" :voice-presence="voicePresence" :voice-rosters="voiceRosters" @select="emit('select', $event)" @create-global="begin()" @create-in-category="begin" @delete-category="triggerRemove" @delete-channel="triggerRemove" @changed="emit('changed')" @participant-menu="(accountID, anchor) => emit('participantMenu', accountID, anchor)" @participant-profile="(accountID, initiator, room) => emit('participantProfile', accountID, initiator, room)" />
  <AdminConfirmation ref="confirmation" id="member-topology-confirm" title="Подтвердите действие" :confirm-label="confirmationLabel" />
  <Teleport to="body"><div v-if="open" class="topology-dialog-backdrop" @click.self="close()"><form ref="dialogForm" tabindex="-1" :aria-busy="busy" class="topology-dialog" :class="{ 'topology-dialog--category': kind === 'CATEGORY' }" role="dialog" aria-modal="true" aria-labelledby="topology-create-title" @submit.prevent="submit" @keydown.esc.stop.prevent="close()" @keydown.stop="containModalTab($event, dialogForm)">
    <DialogShell>
      <template #header><div class="topology-dialog-header"><h2 id="topology-create-title">{{ kind === 'CATEGORY' ? 'Создать раздел' : 'Создать канал' }}</h2><button type="button" aria-label="Закрыть" :disabled="busy" @click="close()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></div></template>
    <p class="topology-dialog-description">{{ kind === 'CATEGORY' ? 'Объедините связанные каналы в одном месте.' : 'Новое место для общения в вашей гильдии.' }}</p>
    <div class="topology-dialog-fields">
      <div v-if="kind !== 'CATEGORY'" class="topology-kind-field"><span>Тип канала</span><div class="topology-kind-selector" role="group" aria-label="Тип канала"><button v-for="option in permittedKinds().filter((candidate) => candidate !== 'CATEGORY')" :key="option" type="button" :aria-pressed="kind === option" :disabled="busy" @click="chooseKind(option)"><svg v-if="option === 'TEXT'" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14M4 15h14M11 3 7 21M17 3l-4 18"/></svg><svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="m11 5-6 4H2v6h3l6 4V5ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/></svg>{{ option === 'TEXT' ? 'Текстовый' : 'Голосовой' }}</button></div></div>
      <TextField ref="nameInput" v-model="name" :label="kind === 'CATEGORY' ? 'Название раздела' : 'Название канала'" :error="error || create.error.value" :disabled="busy" maxlength="80" required @input="changedIntent" />
      <label v-if="kind !== 'CATEGORY'" class="topology-category-field">Раздел<select v-model="categoryId" :disabled="busy" @change="changedIntent"><option v-for="category in topology.categories" :key="category.id" :value="category.id">{{ categoryLabel(category.name) }}</option></select></label>
      <p v-if="kind !== 'CATEGORY'" class="topology-dialog-note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>Канал будет доступен всем участникам.</p>
      <p v-if="kind !== 'CATEGORY' && !topology.categories.length" class="topology-action-error">Сначала создайте раздел.</p>
      <div v-if="createGate" class="topology-create-recovery"><ActionButton type="button" variant="secondary" :busy="busy" label="Проверить результат команды" @click="resolveOutcome(create.check)" /><ActionButton v-if="createGate.replayPermitted" type="button" variant="secondary" :busy="busy" label="Повторить ту же команду" @click="resolveOutcome(create.replay)" /></div>
    </div>
      <template #footer><div class="topology-dialog-actions"><ActionButton type="button" variant="secondary" :disabled="busy" label="Отмена" @click="close()" /><ActionButton type="submit" variant="primary" :busy="busy" :disabled="busy || Boolean(createGate) || (kind !== 'CATEGORY' && !categoryId)" :label="kind === 'CATEGORY' ? 'Создать раздел' : 'Создать канал'" busy-label="Создаём…" /></div></template>
    </DialogShell>
  </form></div></Teleport>
</template>
