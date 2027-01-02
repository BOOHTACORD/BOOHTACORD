import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import type { VoiceConnectionState } from './connection_store'
import type { TopologyChannel } from '../channel/topology_client'
import { miniPlayerVisible, screenViewerMounted } from './mini_player_policy'
import { screenCaptureSupported, screenCaptureUnavailableMessage } from './screen_capture_support'
import type { ScreenViewerCard } from './screen_viewer_controller'

interface ConversationScreenProps {
  visible: boolean
  channel: TopologyChannel | null
  activeVoiceChannel: TopologyChannel | null
  directMessage: unknown
  selectedScreenStreamId: string | null
  screenViewerCards: ScreenViewerCard[]
  screenViewerEnded: boolean
}

export function useConversationScreenState(props: ConversationScreenProps) {
  const screenCaptureAvailable = screenCaptureSupported()
  const captureUnavailableMessage = screenCaptureUnavailableMessage()
  const screenExpanded = ref(false)
  const voiceVisible = computed(() => props.visible && !props.directMessage && props.channel?.kind === 'VOICE')
  const voiceChannel = computed(() => props.channel?.kind === 'VOICE' ? props.channel : props.activeVoiceChannel)
  const pinnedSource = ref<string | null>(null)
  const pinned = computed(() => Boolean(pinnedSource.value && pinnedSource.value === props.selectedScreenStreamId))
  // During admission both join actions are disabled. Keep the scrolling
  // room itself reachable until an interactive view takes its place.
  function voiceJoinRegion(state: VoiceConnectionState) {
    if (state !== 'JOINING' || !voiceVisible.value || voiceChannel.value?.admissionClosed ||
        props.activeVoiceChannel?.id === voiceChannel.value?.id) return
    return { role: 'region', 'aria-label': 'Подключение к голосовому каналу', tabindex: 0 }
  }
  function togglePin() {
    const current = props.screenViewerCards.find(screen => screen.id === props.selectedScreenStreamId)
    if (!current || current.isLocal || props.screenViewerEnded) return
    pinnedSource.value = pinned.value ? null : current.id
  }
  watch([() => props.selectedScreenStreamId, () => props.activeVoiceChannel?.id, () => props.screenViewerEnded], () => {
    pinnedSource.value = null
  }, { flush: 'sync' })
  const miniVisible = computed(() => !screenExpanded.value && pinned.value && miniPlayerVisible(voiceVisible.value, props.selectedScreenStreamId, props.activeVoiceChannel?.id ?? null))
  const keepVoiceRoom = computed(() => screenViewerMounted(voiceVisible.value, pinned.value ? props.selectedScreenStreamId : null, props.activeVoiceChannel?.id ?? null))
  const selectedScreenName = computed(() => props.screenViewerCards.find((screen) => screen.id === props.selectedScreenStreamId)?.participantName ?? null)
  const screenViewerRef = shallowRef<{ selectStream: (id: string) => void } | null>(null)
  let dismissedLocalPreviewId: string | null = null
  const localScreenId = computed(() => props.screenViewerCards.find((screen) => screen.isLocal)?.id ?? null)
  watch(voiceVisible, (visible) => { if (!visible) screenExpanded.value = false })
  watch(() => props.activeVoiceChannel?.id, () => { screenExpanded.value = false })
  watch(() => props.selectedScreenStreamId, (id) => { if (!id) screenExpanded.value = false })
  watch([localScreenId, () => props.selectedScreenStreamId, () => props.screenViewerEnded], async ([localId, selectedId, ended]) => {
    if (!voiceVisible.value || !localId || selectedId !== null || ended || localId === dismissedLocalPreviewId) return
    await nextTick()
    if (props.selectedScreenStreamId === null && !props.screenViewerEnded && localScreenId.value === localId) {
      screenViewerRef.value?.selectStream(localId)
    }
  }, { flush: 'post', immediate: true })
  function watchScreen(id: string): void {
    if (!props.screenViewerCards.some(screen => screen.id === id)) return
    if (props.screenViewerCards.some((screen) => screen.id === id && screen.isLocal)) dismissedLocalPreviewId = null
    screenViewerRef.value?.selectStream(id)
  }
  // Issue #963 U09 B cross-view follow-up: the one honest readiness edge of the existing screen
  // owner. A DM or an open panel view unmounts the pane's viewer, and the roster's watch command
  // is offered only while this very ref can accept the dispatch — never against a missing owner.
  function canWatchScreen(): boolean { return screenViewerRef.value !== null }
  function dismissLocalPreview(): void { dismissedLocalPreviewId = localScreenId.value }
  return { pinned, togglePin, screenCaptureAvailable, captureUnavailableMessage, screenExpanded,
    voiceChannel, voiceJoinRegion, miniVisible, keepVoiceRoom, selectedScreenName, screenViewerRef, watchScreen, canWatchScreen, dismissLocalPreview }
}
