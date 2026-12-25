<script setup lang="ts">
// The roster kick-feedback view (issue #963 U09 B, U15 pending/error/kick): it renders exactly the
// attempt state the #956 kick owner and the attempt fence publish — identity header, pending line,
// failure alert with the recheck/retry commands, recheck state and status line — and owns no attempt
// state. The three focus targets are the kick owner's own refs: the parent hands them over as one
// binding object (script scope keeps the Ref identities a template expression would unwrap) and this
// leaf only writes the live elements into them, so the owner's focus contract is unchanged.
import type { Ref } from 'vue'
import { kickPendingMessage, kickRecheckMessage, type KickRecheckState } from '../member_popover_kick'
import type { CommandFailureFeedback } from '../../request_feedback'

const props = defineProps<{
  visible: boolean; attemptName: string | null; pending: boolean; failure: CommandFailureFeedback | null
  checkVisible: boolean; retryVisible: boolean; recheck: KickRecheckState | null; status: string | null
  focusTargets: { panel: Ref<HTMLElement | null>; check: Ref<HTMLElement | null>; retry: Ref<HTMLElement | null> }
}>()
const emit = defineEmits<{ check: []; retry: [] }>()

function bind(target: Ref<HTMLElement | null>, element: unknown): void {
  target.value = element instanceof HTMLElement ? element : null
}
</script>

<template>
  <div v-if="visible" :ref="(element) => bind(props.focusTargets.panel, element)" class="roster-kick-feedback" data-testid="roster-kick-feedback">
    <p v-if="attemptName" class="roster-kick-target" data-testid="roster-kick-target">Участник: {{ attemptName }}</p>
    <p v-if="pending" class="roster-kick-pending" data-testid="roster-kick-pending" aria-live="polite">{{ kickPendingMessage(attemptName) }}</p>
    <p v-if="failure" class="roster-kick-failure" role="alert">{{ failure.message }} <button v-if="checkVisible" :ref="(element) => bind(props.focusTargets.check, element)" type="button" :disabled="recheck === 'checking'" @click="emit('check')">Проверить состояние</button><button v-if="retryVisible" :ref="(element) => bind(props.focusTargets.retry, element)" type="button" @click="emit('retry')">Повторить отключение</button></p>
    <p v-if="recheck" class="roster-kick-recheck" aria-live="polite">{{ kickRecheckMessage(recheck) }}</p>
    <p v-if="status" data-testid="roster-kick-status" role="status">{{ status }}</p>
  </div>
</template>