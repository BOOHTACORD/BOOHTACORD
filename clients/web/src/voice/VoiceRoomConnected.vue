<script setup lang="ts">
import type { VoiceConnectionState } from './connection_store'
import type { VoiceActivationMode } from './activation_store'
import VoiceRoomFooter from './VoiceRoomFooter.vue'

defineProps<{
  roomName: string
  voiceState: VoiceConnectionState
  activationMode: VoiceActivationMode
  screenError: string | null
  screenNotice?: string | null
  ended: boolean
  screenCount: number
  participantCount: number
}>()
</script>

<template>
  <div class="room-intro">
    <VoiceRoomFooter :channel-name="roomName" :state="voiceState" :activation-mode="activationMode"
      :participant-count="participantCount" :screen-count="screenCount" />
  </div>
  <p v-if="screenError" class="state state-error" role="alert">{{ screenError }}</p>
  <p v-if="screenNotice" class="state screen-outcome-notice" role="status">{{ screenNotice }}</p>
  <p v-else-if="voiceState === 'CONNECTED' || voiceState === 'LISTENER'" class="empty-stage">
    {{ ended ? 'Демонстрация завершена.' : screenCount ? 'Выберите экран в списке участников.' : 'Участники пока не показывают экран.' }}
  </p>
</template>

<style scoped>
.empty-stage { margin: auto; color: var(--gc-text-secondary); text-align: center; overflow-wrap: anywhere; }
</style>
