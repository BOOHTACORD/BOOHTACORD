<script setup lang="ts">
import { nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'
import { readTelemetry, writeTelemetry, type TelemetrySettings } from './client'
import ActionButton from '../../shared/action_button/ActionButton.vue'
const value = ref<TelemetrySettings | null>(null), busy = ref(false), kind = ref<'read' | 'write' | null>(null), error = ref(''), endpoint = ref(''), consent = ref(false)
let generation = 0, controller: AbortController | null = null
const labels: Record<string, string> = { disabled: 'Отправка выключена', unavailable: 'ID установки недоступен', never_connected: 'Нет подтверждения приёма', exporting: 'Центр принимает данные', degraded: 'Ошибка доставки', revoked: 'Регистрация отозвана', stale: 'Нет свежего подтверждения' }
async function update(mode?: 'local_only' | 'central'): Promise<number> {
  if (busy.value) return generation
  const ticket = ++generation; controller = new AbortController(); busy.value = true; kind.value = mode ? 'write' : 'read'; error.value = ''
  try {
    const result = mode ? await writeTelemetry({ mode, endpoint: endpoint.value.trim(), confirmed: consent.value }, undefined, controller.signal) : await readTelemetry(undefined, controller.signal)
    if (ticket === generation) { value.value = result; consent.value = false }
  } catch (reason) { if (ticket === generation) error.value = reason instanceof Error ? reason.message : 'Не удалось загрузить телеметрию.' }
  finally { if (ticket === generation) { busy.value = false; kind.value = null } }
  return ticket
}
// The rendered disabled gate drops the focus to the body while the read is held, so the trigger and its focus
// state are captured before the first await and the admitted read returns its own ticket: update() bumps the
// generation it is admitted under, so only that returned ticket can identify this read afterwards. The
// handoff reaches the same enabled control only while that ticket is still the live generation, only while
// the control is connected again and only when the focus actually fell to the body, so a deactivation, an
// unmount or a newer read never receives a stale one. The aggregate busy keeps the control disabled during a
// setup/disable write while only the real admitted GET is announced as busy.
async function refreshClicked(event: MouseEvent): Promise<void> {
  if (busy.value) return
  const trigger = event.currentTarget as HTMLElement, wasFocused = document.activeElement === trigger
  const ticket = await update()
  await nextTick()
  if (!wasFocused || ticket !== generation || !trigger.isConnected || busy.value) return
  if (document.activeElement === document.body) trigger.focus()
}
function stop() { generation++; controller?.abort(); busy.value = false; kind.value = null; consent.value = false; value.value = null }
onMounted(() => { void update() }); onActivated(() => { if (!value.value) void update() }); onBeforeUnmount(stop); onDeactivated(stop)
</script>
<template>
  <section class="installation-telemetry" aria-labelledby="installation-telemetry-title" :aria-busy="busy">
    <h2 id="installation-telemetry-title">Диагностика установки</h2>
    <p>По умолчанию диагностика остаётся на вашем сервере. Подключение центра добровольное; чат и голос работают независимо от его доступности.</p>
    <template v-if="value">
      <dl><dt>ID установки</dt><dd>{{ value.installation_id || 'Недоступен' }}</dd><dt>Режим</dt><dd>{{ value.mode === 'central' ? 'Метрики и очищенные traces' : 'Только локально' }}</dd><dt>Регистрация</dt><dd>{{ value.registered ? 'Есть credential установки' : 'Не подключена' }}</dd><dt>Доставка</dt><dd role="status">{{ labels[value.state] }}</dd><dt>Последнее подтверждение приёма</dt><dd>{{ value.last_accepted_at || 'Ещё не получено' }}</dd></dl>
      <p>Подтверждение приёма не гарантирует длительное хранение. Отсутствие данных не означает, что сервер выключен.</p>
      <button v-if="value.mode === 'central'" class="gc-button gc-button--secondary" type="button" :disabled="busy" @click="update('local_only')">Выключить отправку</button>
      <form v-else @submit.prevent="update('central')">
        <label for="telemetry-central-endpoint">HTTPS-адрес центра</label><input id="telemetry-central-endpoint" v-model="endpoint" class="gc-field" type="url" placeholder="https://telemetry.example.org" :disabled="busy" required autocomplete="off">
        <label class="telemetry-consent"><input v-model="consent" type="checkbox" :disabled="busy">Разрешаю отправлять агрегированные метрики и очищенные traces со стабильными псевдонимами пользователей. Содержимое переписки, вложения, звук и экран не отправляются.</label>
        <button class="gc-button" type="submit" :disabled="busy || !consent || !endpoint.trim() || value.state === 'unavailable'">Подключить центр</button>
      </form>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
    <ActionButton variant="secondary" :busy="kind === 'read'" :disabled="busy" label="Обновить состояние" busy-label="Проверяем…" @click="refreshClicked" />
  </section>
</template>
<style scoped>
.installation-telemetry { display: grid; gap: 12px; padding: 24px; max-width: 640px; overflow-wrap: anywhere; }
form { display: grid; gap: 12px; } dl { display: grid; gap: 6px; } dd { margin: 0 0 10px; } .telemetry-consent { display: flex; gap: 10px; align-items: flex-start; } .telemetry-consent input { min-width: 24px; min-height: 24px; } button { min-height: 44px; justify-self: start; }
/* The migrated read control keeps the accepted gc-button box: the surface rule owns the geometry and the
   shared sheet imported after this one wins the (0,1,1) paint tie. */
.installation-telemetry > button.action-button { border-radius: var(--gc-radius-md); padding: 0 var(--gc-space-4); font-weight: var(--gc-weight-semibold); }
</style>
