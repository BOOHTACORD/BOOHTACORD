<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import type { TopologyCategory } from '../../channel/topology_client'
import { createGuildSettingsState } from './state'
import AdminTelemetrySettings from '../telemetry/AdminTelemetrySettings.vue'
import ActionButton from '../../shared/action_button/ActionButton.vue'
const props = defineProps<{ categories: TopologyCategory[] }>()
const state = createGuildSettingsState()
const { name, welcome, afkChannel, afkTimeout, revision, busy, error, saved, dirty } = state
// The owner's single busy ref tells the running command apart by revision: with a revision it is
// the save, without one it is the load. retryInFlight keeps a clicked retry mounted while held and
// admits it exactly once: props.busy only reaches ActionButton after Vue's render flush, so a
// same-tick second click is rejected by this synchronous owner gate before any DOM prop changes.
const saveBusy = computed(() => busy.value && revision.value > 0)
const loadBusy = computed(() => busy.value && !revision.value)
const retryInFlight = ref(false)
async function retryLoad(): Promise<void> { if (retryInFlight.value) return; retryInFlight.value = true; try { await state.load() } finally { retryInFlight.value = false } }
const channels = computed(() => props.categories.flatMap(category => category.channels).filter(channel => channel.kind === 'TEXT' && !channel.admissionClosed))
const voiceChannels = computed(() => props.categories.flatMap(category => category.channels).filter(channel => channel.kind === 'VOICE' && !channel.admissionClosed))
function updateAfkChannel(event: Event): void {
  if (event.target instanceof HTMLSelectElement) state.changeAfkChannel(event.target.value || null)
}
onMounted(() => { void state.load() }); onBeforeUnmount(state.dispose)
</script>
<template>
  <div>
  <form class="guild-settings" aria-label="Настройки гильдии" :aria-busy="busy" @submit.prevent="state.save(channels.map(channel => channel.id), voiceChannels.map(channel => channel.id))">
    <h2>Гильдия</h2>
    <label for="guild-name">Название гильдии</label><input id="guild-name" class="gc-field" v-model="name" :disabled="busy || !revision" autocomplete="off" aria-describedby="guild-name-help">
    <small id="guild-name-help">От 1 до 80 символов, без переводов строк.</small>
    <label for="guild-welcome">Приветствия новых участников</label>
    <select id="guild-welcome" class="gc-field" v-model="welcome" :disabled="busy || !revision">
      <option :value="null">Не отправлять</option>
      <option v-if="welcome && !channels.some(channel => channel.id === welcome)" :value="welcome" disabled>Выбранный канал недоступен</option>
      <option v-for="channel in channels" :key="channel.id" :value="channel.id"># {{ channel.name }}</option>
    </select>
    <small v-if="!channels.length">Нет доступных текстовых каналов. Приветствия можно оставить выключенными.</small>
    <label for="guild-afk-channel">AFK-канал</label>
    <select id="guild-afk-channel" class="gc-field" :value="afkChannel" :disabled="busy || !revision" @change="updateAfkChannel">
      <option value="">Не использовать</option>
      <option v-if="afkChannel && !voiceChannels.some(channel => channel.id === afkChannel)" :value="afkChannel" disabled>Выбранный канал недоступен</option>
      <option v-for="channel in voiceChannels" :key="channel.id" :value="channel.id">{{ channel.name }}</option>
    </select>
    <label for="guild-afk-timeout">Перемещать после неактивности</label>
    <select id="guild-afk-timeout" class="gc-field" v-model.number="afkTimeout" :disabled="busy || !revision || !afkChannel">
      <option :value="0" disabled>Сначала выберите AFK-канал</option>
      <option v-for="seconds in [60, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 86400]" :key="seconds" :value="seconds">{{ seconds < 3600 ? `${seconds / 60} мин.` : `${seconds / 3600} ч.` }}</option>
    </select>
    <small>Таймер сбрасывают действия в BOOHTACORD и активная речь в голосе. В AFK-канале микрофон будет отключён.</small>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="settings-actions"><span role="status" aria-live="polite">{{ busy ? revision ? 'Сохраняем…' : 'Загружаем…' : dirty ? 'Есть несохранённые изменения' : saved ? 'Настройки сохранены.' : 'Изменения не внесены' }}</span>
    <ActionButton variant="secondary" :disabled="busy || !dirty" label="Отменить" @click="state.cancel" />
    <ActionButton variant="primary" type="submit" :busy="saveBusy" busy-label="Сохраняем…" :disabled="busy || !revision || !dirty" label="Сохранить" /></div>
    <ActionButton v-if="!revision && (!busy || retryInFlight)" variant="secondary" :busy="loadBusy" busy-label="Загружаем…" label="Загрузить настройки" @click="retryLoad" />
    <details class="copy-help"><summary>О названии гильдии</summary><p>Название отображается участникам и на экране входа.</p></details>
  </form>
  <AdminTelemetrySettings />
  </div>
</template>
<style scoped>
.guild-settings { display: grid; gap: 12px; max-width: 580px; padding: 24px; }
/* The migrated controls keep the accepted gc-button box and disabled compositing; the shared
   ActionButton owns paint, the ring and the busy label swap. */
.guild-settings .action-button { justify-self: start; min-block-size: max(var(--gc-size-control), 2.25rem); border-radius: var(--gc-radius-md); padding: var(--gc-space-2) var(--gc-space-3); font-weight: var(--gc-weight-medium); }
.guild-settings .action-button:disabled { opacity: .48; }
@media (max-width: 720px), (pointer: coarse) { .guild-settings .action-button { min-block-size: max(var(--gc-size-touch), 2.75rem); } }
</style>
