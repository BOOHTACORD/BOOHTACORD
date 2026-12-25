<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { listAuditEvents, type AuditEvent } from '../../identity/admin_directory_client'
import ActionButton from '../../shared/action_button/ActionButton.vue'
import { requestFailureMessage } from '../../request_feedback'
import AdminAuditFilters from './AdminAuditFilters.vue'
import { presentAuditEvent } from './audit_event_display'
import { appendAuditPage, filterAuditEvents, groupAuditDays, type AuditFilters } from './audit_filter'

const events = ref<AuditEvent[]>([])
const cursor = ref<string | undefined>()
// Synchronous read admission: exactly one in-flight identity at a time, so the initiating
// control owns the only truthful busy announcement while the sibling stays natively disabled
// without busy; the guard rejects same-task duplicates before the first await.
const pendingRead = ref<'refresh' | 'page' | null>(null)
const loading = computed(() => pendingRead.value !== null)
const error = ref<string | null>(null)
const filters = ref<AuditFilters>({ scope: 'all' })
const refreshButton = ref<{ focus: () => void } | null>(null)
const filtered = computed(() => filterAuditEvents(events.value, filters.value))
const days = computed(() => groupAuditDays(filtered.value).map((day) => ({ ...day,
  events: day.events.map((event) => ({ ...event, ...presentAuditEvent(event) })),
})))
const hasFilter = computed(() => filters.value.scope !== 'all' || Boolean(filters.value.from || filters.value.to || filters.value.type || filters.value.actor))

async function fetchPage(kind: 'refresh' | 'page', before?: string): Promise<void> {
  pendingRead.value = kind
  error.value = null
  try {
    const page = await listAuditEvents(before)
    events.value = before ? appendAuditPage(events.value, page.events) : page.events
    cursor.value = page.next_cursor
  } catch (cause) { error.value = requestFailureMessage(cause, 'Не удалось загрузить аудит.') }
  finally { pendingRead.value = null }
}

// The trigger and its focus are captured before the first await; the focus return fires only
// when focus actually fell to the body, a disappearing exhausted trigger hands over to the
// always-mounted enabled refresh, and an independent focus is never stolen.
function settleReadFocus(trigger: HTMLElement, wasFocused: boolean, exhausted: boolean): void {
  if (!wasFocused || document.activeElement !== document.body) return
  if (trigger.isConnected) trigger.focus()
  else if (exhausted) refreshButton.value?.focus()
}

async function refreshClicked(event: MouseEvent): Promise<void> {
  if (pendingRead.value) return
  const trigger = event.currentTarget as HTMLElement
  const wasFocused = document.activeElement === trigger
  await fetchPage('refresh')
  await nextTick()
  settleReadFocus(trigger, wasFocused, false)
}

async function pageClicked(event: MouseEvent): Promise<void> {
  if (pendingRead.value) return
  const trigger = event.currentTarget as HTMLElement
  const wasFocused = document.activeElement === trigger
  await fetchPage('page', cursor.value)
  await nextTick()
  settleReadFocus(trigger, wasFocused, cursor.value === undefined)
}

onMounted(() => { void fetchPage('refresh') })
</script>

<template>
  <section class="admin-audit" aria-labelledby="admin-audit-title">
    <header class="admin-section-heading"><div><h2 id="admin-audit-title">Аудит</h2><p>События управления без содержимого сообщений</p></div>
      <ActionButton ref="refreshButton" variant="secondary" label="Обновить" busy-label="Обновляем…" :busy="pendingRead === 'refresh'" :disabled="loading" @click="refreshClicked" /></header>
    <AdminAuditFilters v-model:filters="filters" :events="events" />
    <p class="admin-audit-results" role="status" aria-live="polite">Показано: {{ filtered.length }} из {{ events.length }} загруженных</p>
    <p class="admin-audit-scope">Фильтр по загруженным записям. Более ранние события — на следующей странице.</p>
    <p v-if="loading && !events.length" class="state" aria-live="polite">Загружаем аудит…</p>
    <p v-else-if="!loading && !events.length && !error" class="state">Записей пока нет.</p>
    <p v-else-if="!filtered.length && hasFilter" class="state">Среди загруженных записей совпадений нет.</p>
    <section v-for="day in days" :key="day.key" class="admin-audit-day" :aria-label="day.label">
      <h3>{{ day.label }}</h3>
      <ol class="audit-event-list">
        <li v-for="event in day.events" :key="event.id">
          <div class="admin-audit-summary"><span><strong>{{ event.actor }}</strong> → {{ event.title }}<template v-if="event.target"> → {{ event.target }}</template></span>
            <time :datetime="event.created_at">{{ new Date(event.created_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }}</time></div>
          <details class="admin-audit-details"><summary>Детали события</summary>
            <dl><dt>Тип</dt><dd>{{ event.event_type }}</dd><dt>Время</dt><dd>{{ new Date(event.created_at).toLocaleString('ru-RU') }}</dd>
              <template v-if="event.target"><dt>Объект</dt><dd>{{ event.target }}</dd></template></dl>
          </details>
        </li>
      </ol>
    </section>
    <ActionButton v-if="cursor" class="admin-more" type="button" variant="secondary" label="Показать более ранние" busy-label="Загружаем…" :busy="pendingRead === 'page'" :disabled="loading" @click="pageClicked" />
    <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
  </section>
</template>