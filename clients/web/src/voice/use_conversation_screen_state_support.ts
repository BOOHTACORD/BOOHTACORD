// Shared test harness for the two useConversationScreenState specs: the props factory and the card
// fixtures both suites build on. Pure fixtures — no production state and no assertions; vitest only
// discovers src/**/*.spec.ts, so this module is not a test file. The watch-owner readiness suite
// (issue #963 U09 B acceptance) lives in use_conversation_screen_state_watch_owner.spec.ts; the
// local preview suite stays in use_conversation_screen_state.spec.ts.
import { reactive } from 'vue'
import type { ScreenViewerCard } from './screen_viewer_controller'

export function screenProps(overrides: Partial<{ visible: boolean; selectedScreenStreamId: string | null }> = {}) {
  return reactive({
    visible: true,
    channel: { id: 'voice', kind: 'VOICE' as const, name: 'Общий', position: 0, admissionClosed: false },
    activeVoiceChannel: null,
    directMessage: null,
    selectedScreenStreamId: null as string | null,
    screenViewerCards: [] as ScreenViewerCard[],
    screenViewerEnded: false,
    ...overrides,
  })
}

export function localScreen(id = 'local:account:screen'): ScreenViewerCard {
  return { hasAudio: false, id, isLocal: true, participantId: 'account', participantName: 'Ваш экран' }
}

export function voiceChannel() {
  return { id: 'voice', kind: 'VOICE' as const, name: 'Общий', position: 0, admissionClosed: false }
}