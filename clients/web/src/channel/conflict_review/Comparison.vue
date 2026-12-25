<script setup lang="ts">
import { computed } from 'vue'

import ActionButton from '../../shared/action_button/ActionButton.vue'

const props = defineProps<{ before: string; current: string | null; proposed: string; ready: boolean; busy?: boolean; applyBusy?: boolean; refreshBusy?: boolean; refreshDisabled?: boolean }>()
const emit = defineEmits<{ apply: [event: MouseEvent]; discard: [event: MouseEvent]; refresh: [event: MouseEvent] }>()
// The refresh announces busy only for the owner's real readback hold: a parent mutation busy holds
// it disabled without the busy label, so the unmigrated callers keep their idle-label semantics.
// The gate is ||, never ??: Vue casts an absent Boolean prop to false, so ?? would stop at that false.
const refreshGate = computed(() => props.busy || props.refreshDisabled || props.refreshBusy || false)
const refreshHeld = computed(() => Boolean(props.refreshBusy))
// The decision pair shares one data-availability gate: the same comparison decision must wait for
// the owner's held real readback, the ready review stays the only admissible state, and only the
// reviewed apply ever announces a busy pair. A disabled control can still receive a manually
// dispatched click, so both decisions keep the refresh's explicit synchronous guard. The
// shared busy gate disables the family without announcing a write: only the owner's explicit
// applyBusy — the actually admitted reviewed mutation — paints the apply busy pair, so an
// unrelated owner loading flag (a role review or member list GET) never claims a pending apply.
const decisionGate = computed(() => props.busy || props.refreshBusy || !props.ready)
function refreshClicked(event: MouseEvent): void {
  if (refreshGate.value) return
  emit('refresh', event)
}
function applyClicked(event: MouseEvent): void {
  if (decisionGate.value) return
  emit('apply', event)
}
function discardClicked(event: MouseEvent): void {
  if (decisionGate.value) return
  emit('discard', event)
}
</script>
<template>
  <section role="region" aria-label="Сравнение конфликтующих изменений" class="admin-conflict-review">
    <h4>Другой администратор изменил данные</h4>
    <dl><dt>Было</dt><dd>{{ before }}</dd><dt>Теперь на сервере</dt><dd>{{ current ?? 'Нужно обновить данные' }}</dd><dt>Ваше изменение</dt><dd>{{ proposed }}</dd></dl>
    <p>Повторная запись возможна только после проверки актуальных данных.</p>
    <div class="admin-conflict-review__actions">
      <ActionButton type="button" variant="secondary" :busy="refreshHeld" :disabled="refreshGate" label="Обновить сравнение" busy-label="Обновляем…" @click="refreshClicked" />
      <ActionButton type="button" variant="secondary" :disabled="decisionGate" label="Принять серверные данные" @click="discardClicked" />
      <ActionButton type="button" variant="primary" :busy="applyBusy" :disabled="decisionGate" label="Проверено — применить моё изменение" busy-label="Применяем…" @click="applyClicked" />
    </div>
  </section>
</template>

<style scoped>
.admin-conflict-review {
  min-width: 0;
  overflow-wrap: anywhere;
}
/* The decision family shares one wrapping flex row with the 8px space token, so every control
   keeps its full 5px focus-ring reach (outline 2 + offset 3) clear of the abutting siblings —
   the flush native pair let the apply box overpaint the discard ring at 393/320 root 200%. */
.admin-conflict-review__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gc-space-2);
}
.admin-conflict-review__actions > .action-button {
  min-height: 36px;
  padding: 4px 10px;
  max-width: 100%;
  /* The minimal focus scroll aligns a bottom-of-fold control flush with the scrollport edge and
     clips the 5px ring reach; the 8px scroll margin keeps the whole ring inside the viewport
     after the natural Tab walk at 393/320 root 200%. */
  scroll-margin-bottom: var(--gc-space-2);
}
</style>