<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { avatarBackground, avatarForeground } from '../design/avatar_color'
import { participantAudioMessage, screenAudioMessage } from './screen_audio_copy'
import ScreenMiniToolbar from './ScreenMiniToolbar.vue'
import ScreenViewerAudioControl from './ScreenViewerAudioControl.vue'
import ScreenViewerRail from './ScreenViewerRail.vue'
import ScreenViewerParticipantStrip from './ScreenViewerParticipantStrip.vue'
import ScreenReceiverDiagnosticsPanel from './ScreenReceiverDiagnosticsPanel.vue'
import DiagnosisPanel from './viewer_diagnosis/Panel.vue'
import type { ScreenDiagnostics } from './screen_diagnostics'
import { markScreenSelected } from '../telemetry/journey_intervals/runtime'
import type { ScreenViewerCard } from './screen_viewer_controller'
import type { VoiceVolumeParticipant } from './voice_volume_controls'
import type { ParticipantMenuAnchor } from './participant_menu/anchor'
import { createScreenFullscreenControls } from './screen_fullscreen_controls'
import { createViewerSurfaceEntry } from './viewer_participant_surface'
import { useScreenPlaybackQuality } from './screen_playback_quality'
import { useScreenReceiverDiagnostics } from './use_screen_receiver_diagnostics'
import { buildScreenClientReport, startScreenClientReporting, webPlatform } from './screen_client_reporter'
import { streamStartChime } from './stream_start_runtime'
import { voiceViewTransitionSound } from './voice_view_transition_sound'
const props = withDefaults(defineProps<{ pinned?: boolean; audioMuted: boolean; cards: ScreenViewerCard[]; deafened: boolean; ended: boolean; error: string | null; expanded: boolean; microphoneActionDisabled?: boolean; microphoneActionLabel?: string; mini?: boolean; ownScreenSharing?: boolean; participants: VoiceVolumeParticipant[]; screenWatcherIds?: string[]; selfAccountId?: string; selfMicrophoneMuted: boolean; selfMicrophoneUnavailable: boolean; selfName: string | null; selfSpeaking: boolean; selectedAudioVolume: number; selectedId: string | null; sourceDiagnostics?:ScreenDiagnostics }>(), { microphoneActionDisabled: false, microphoneActionLabel: '', screenWatcherIds: () => [] })
const emit = defineEmits<{ togglePin: []; leave: []; changeQuality: []; clear: []; retry: [automatic?: boolean]; select: [id: string, video: HTMLVideoElement | null, audio: HTMLAudioElement | null]; setAudioVolume: [percent: number]; openParticipantMenu: [participant: VoiceVolumeParticipant, anchor: ParticipantMenuAnchor]; openParticipantProfile: [accountID: string, initiator: HTMLElement]; stopScreen: []; toggleAudio: []; toggleMicrophone: []; 'update:expanded': [expanded: boolean] }>()
const video = ref<HTMLVideoElement | null>(null)
const audio = ref<HTMLAudioElement | null>(null)
const stage = ref<HTMLDivElement | null>(null)
const viewerElement = ref<HTMLElement | null>(null)
const compactViewerControls = ref(false)
const moreActions = ref<HTMLDetailsElement | null>(null)
const auxiliaryPanel = ref<'streams' | 'participants' | null>(null)
const auxiliaryTrigger = ref<HTMLElement | null>(null)
function togglePanel(panel: 'streams' | 'participants', event: MouseEvent): void {
  auxiliaryTrigger.value = event.currentTarget as HTMLElement
  auxiliaryPanel.value = auxiliaryPanel.value === panel ? null : panel
  if (auxiliaryPanel.value && event.detail === 0) {
    void nextTick(() => viewerElement.value?.querySelector<HTMLElement>('#screen-viewer-auxiliary-panel')?.focus({ preventScroll: true }))
  }
}
function closePanel(restoreFocus = false): void {
  auxiliaryPanel.value = null
  if (restoreFocus) auxiliaryTrigger.value?.focus({ preventScroll: true })
}
function dismissPanels(event: PointerEvent): void {
  if (!(event.target instanceof Element)) return
  // The accepted participant menu is a nested surface the strip's own entry opens; it teleports
  // beside the app root, so its pointerdown is a surface interaction, never an outside dismissal
  // of the viewer's panel (issue #963 U09 B, Web packet 8 drawer follow-up).
  if (event.target.closest('.participant-menu')) return
  if (!event.target.closest('.screen-viewer-panels')) closePanel()
}
const fullscreenActive = ref(false)
const fullscreenFeedback = ref('')
const playbackFeedback = ref('')
const videoPaused = ref(false)
const stageControlsVisible = ref(false)
const videoPlaybackBlocked=ref(false),audioPlaybackBlocked=ref(false)
const playbackBlocked = computed(() => videoPlaybackBlocked.value || audioPlaybackBlocked.value)
let playbackRequestGeneration=0,requestedSelectionId:string|null=null
const { firstFrameMs, presentationSource, actualVideoQuality, markVideoReady,playbackFps,presentedFrames,refreshVideoQuality, resetVideoFrame, videoReady } = useScreenPlaybackQuality(video, () => props.selectedId, () => props.ended)
let fullscreenControls: ReturnType<typeof createScreenFullscreenControls> | null = null
// The viewer's participant-surface entries (issue #963 U09 B, Web packet 8 drawer follow-up): the
// accepted participant menu teleports beside the app root and the members drawer is root-level
// chrome, so the fullscreen stage excludes both — an entry opened from the strip would strand focus
// on an invisible surface. The leaf releases the stage through this very fullscreen control first
// and only then forwards the entry; the fullscreenchange sync keeps the state consistent and the
// existing fullscreen controls remain untouched.
const viewerEntry = createViewerSurfaceEntry({
  isStageFullscreen: () => fullscreenActive.value,
  releaseStage: async () => {
    if (!fullscreenActive.value) return true
    try {
      const available = await fullscreenControls?.toggle()
      if (available) return true
      fullscreenFeedback.value = 'Полноэкранный режим недоступен в этом браузере.'
      return false
    } catch {
      fullscreenFeedback.value = 'Не удалось выйти из полноэкранного режима.'
      return false
    }
  },
  emitMenu: (participant, anchor) => emit('openParticipantMenu', participant, anchor),
  emitProfile: (accountID, initiator) => emit('openParticipantProfile', accountID, initiator),
})
let stopReporting: (() => void) | null = null
let stageControlsHideTimer: number | null = null
let stageResizeObserver: ResizeObserver | null = null
const selectedStream = computed(() => props.cards.find((stream) => stream.id === props.selectedId) ?? null)
const {metrics:receiverMetrics,sampledAt:receiverSampledAt,refresh:refreshReceiverMetrics}=useScreenReceiverDiagnostics(selectedStream,()=>props.ended)
const adjustable = computed(() => Boolean(selectedStream.value?.hasAudio && selectedStream.value.accountId && !selectedStream.value.isLocal))
const audioMessage = computed(() => selectedStream.value ? screenAudioMessage({ isLocal: Boolean(selectedStream.value.isLocal), hasAudio: selectedStream.value.hasAudio, adjustable: adjustable.value }) : '')
function reportPlaybackError(cause:unknown,audioOutput=false):void {if(cause instanceof DOMException&&cause.name==='NotAllowedError'){if(audioOutput){audioPlaybackBlocked.value=true;playbackFeedback.value='Браузер заблокировал звук. Нажмите «Повторить» ещё раз после разрешения звука.';return}videoPlaybackBlocked.value=true;playbackFeedback.value='Браузер заблокировал воспроизведение. Нажмите «Повторить» после разрешения.'}}
function playFromGesture(stream=selectedStream.value):void {
  const generation=++playbackRequestGeneration
  if(videoPaused.value)return
  if(video.value)void video.value.play().then(()=>{if(generation===playbackRequestGeneration){videoPlaybackBlocked.value=false;if(!audioPlaybackBlocked.value)playbackFeedback.value=''}}).catch(cause=>{if(generation===playbackRequestGeneration)reportPlaybackError(cause)})
  if(stream?.hasAudio&&!stream.isLocal&&audio.value)void audio.value.play().then(()=>{if(generation===playbackRequestGeneration){audioPlaybackBlocked.value=false;if(!videoPlaybackBlocked.value)playbackFeedback.value=''}}).catch(cause=>{if(generation===playbackRequestGeneration)reportPlaybackError(cause,true)})
}
async function toggleVideoPause(): Promise<void> {
  if (!video.value || props.ended) return
  if (!videoPaused.value) { playbackRequestGeneration += 1; videoPaused.value = true; video.value.pause(); audio.value?.pause(); return }
  const generation = ++playbackRequestGeneration
  const audioPlayback = selectedStream.value?.hasAudio && !selectedStream.value.isLocal ? audio.value?.play() : undefined
  try {
    await video.value.play()
    if (generation === playbackRequestGeneration) { videoPaused.value = false; videoPlaybackBlocked.value = false; playbackFeedback.value = '' }
    if (audioPlayback) {
      try {
        await audioPlayback
        if (generation === playbackRequestGeneration) { audioPlaybackBlocked.value = false; if (!videoPlaybackBlocked.value) playbackFeedback.value = '' }
      } catch (cause) { if (generation === playbackRequestGeneration) reportPlaybackError(cause, true) }
    }
  } catch (cause) { if (generation === playbackRequestGeneration) { audio.value?.pause(); reportPlaybackError(cause) } }
}
function select(id: string): void {
  if (auxiliaryPanel.value) void nextTick(() => auxiliaryTrigger.value?.focus())
  auxiliaryPanel.value = null
  if (id === props.selectedId) return
  const previous = selectedStream.value ? { id: selectedStream.value.id, isLocal: Boolean(selectedStream.value.isLocal) } : null
  const next = props.cards.find((stream) => stream.id === id)
  const sound = voiceViewTransitionSound(previous, next ? { id: next.id, isLocal: Boolean(next.isLocal) } : null)
  if (sound) streamStartChime.playVoiceEvent(sound)
  requestedSelectionId=id
  videoPaused.value=false
  videoPlaybackBlocked.value=false
  audioPlaybackBlocked.value=false
  markScreenSelected(video.value)
  emit('select',id,video.value,audio.value)
  playFromGesture(next)
}
function clearViewing(): void {
  if (selectedStream.value && !selectedStream.value.isLocal) streamStartChime.playVoiceEvent('stream-view-stopped')
  emit('clear')
}
function retry(automatic=false): void {
  playbackFeedback.value = ''
  if(!automatic&&playbackBlocked.value){markScreenSelected(video.value);if(videoPlaybackBlocked.value)resetVideoFrame();playFromGesture();return}
  markScreenSelected(video.value)
  resetVideoFrame()
  emit('retry',automatic)
  if(!automatic)playFromGesture()
}
function changeQuality(): void { if (moreActions.value) moreActions.value.open = false; emit('changeQuality') }
function revealStageControls(): void {
  stageControlsVisible.value = true
  if (stageControlsHideTimer !== null) window.clearTimeout(stageControlsHideTimer)
  stageControlsHideTimer = window.setTimeout(() => {
    const pinnedControl = viewerElement.value?.querySelector('.stream-diagnostics[open], .screen-audio-control [aria-expanded="true"]')
    if (!moreActions.value?.open && !pinnedControl) stageControlsVisible.value = false
    stageControlsHideTimer = null
  }, 1800)
}
async function stopWatching(): Promise<void> {
  if (moreActions.value) moreActions.value.open = false
  if (fullscreenActive.value) {
    try {
      const available = await fullscreenControls?.toggle()
      if (!available) { fullscreenFeedback.value = 'Полноэкранный режим недоступен в этом браузере.'; return }
    } catch {
      fullscreenFeedback.value = 'Не удалось выйти из полноэкранного режима.'
      return
    }
  }
  clearViewing()
}
function selectStream(id: string): void { select(id) }
defineExpose({ selectStream })
function stageVisible():boolean {const box=stage.value?.getBoundingClientRect();return Boolean(document.visibilityState==='visible'&&box&&box.width>0&&box.height>0&&box.bottom>0&&box.right>0&&box.top<innerHeight&&box.left<innerWidth)}
watch(()=>props.selectedId,id=>{videoPaused.value=false;if(requestedSelectionId===id){requestedSelectionId=null;return}requestedSelectionId=null;playbackRequestGeneration+=1;videoPlaybackBlocked.value=false;audioPlaybackBlocked.value=false})
watch(() => props.expanded, async () => {
  await nextTick()
  const target = props.mini
    ? viewerElement.value?.querySelector<HTMLElement>('.screen-mini-actions button[aria-label="Вернуть просмотр в приложение"]')
    : viewerElement.value?.querySelector<HTMLElement>('.stream-more-actions > summary')
      ?? viewerElement.value?.querySelector<HTMLElement>('.stream-return-to-participants')
      ?? viewerElement.value?.querySelector<HTMLElement>('.screen-stage-action')
  target?.focus({ preventScroll: true })
})
function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && auxiliaryPanel.value) {
    auxiliaryPanel.value = null
    auxiliaryTrigger.value?.focus({ preventScroll: true })
    event.preventDefault(); event.stopImmediatePropagation(); return
  }
  if (event.key === 'Escape' && props.expanded) emit('update:expanded', false)
}
onMounted(() => {
  fullscreenControls = createScreenFullscreenControls(() => stage.value, document, (active) => { fullscreenActive.value = active })
  const platform = webPlatform(navigator.userAgent)
  stopReporting = startScreenClientReporting(() => buildScreenClientReport({
    platform, selected: !videoPaused.value && Boolean(selectedStream.value && !selectedStream.value.isLocal && !props.ended),
    hasTrack: Boolean(selectedStream.value?.readReceiverStats), videoReady: videoReady.value,
    firstFrameMs: firstFrameMs.value, presentationSource: presentationSource.value, playbackFps: playbackFps.value, receiverMetrics: receiverMetrics.value,
    sampledAt: receiverSampledAt.value ?? undefined,
    frameWidth: video.value?.videoWidth, frameHeight: video.value?.videoHeight,
  }), () => document.visibilityState === 'visible')
  if (stage.value) {
    const updateControlDensity = (width: number) => { compactViewerControls.value = width < 720 }
    updateControlDensity(stage.value.getBoundingClientRect().width)
    stageResizeObserver = new ResizeObserver(entries => updateControlDensity(entries[0]?.contentRect.width ?? 0))
    stageResizeObserver.observe(stage.value)
  }
  window.addEventListener('keydown', handleKeydown)
  document.addEventListener('pointerdown', dismissPanels, true)
})
onBeforeUnmount(() => {
  stopReporting?.()
  fullscreenControls?.dispose()
  stageResizeObserver?.disconnect()
  if (stageControlsHideTimer !== null) window.clearTimeout(stageControlsHideTimer)
  window.removeEventListener('keydown', handleKeydown)
  document.removeEventListener('pointerdown', dismissPanels, true)
  if (props.expanded) emit('update:expanded', false)
  emit('clear')
})
async function toggleFullscreen(): Promise<void> {
  fullscreenFeedback.value = ''
  try {
    const available = await fullscreenControls?.toggle()
    if (!available) fullscreenFeedback.value = 'Полноэкранный режим недоступен в этом браузере.'
    else revealStageControls()
  } catch {
    fullscreenFeedback.value = 'Не удалось изменить режим полноэкранного просмотра.'
  }
}
</script>
<template>
  <section ref="viewerElement" class="screen-viewer stream-wrap" :class="{ 'screen-viewer--compact': !mini }" aria-label="Демонстрация экрана">
    <ScreenMiniToolbar v-if="mini && selectedId" :name="selectedStream?.participantName ?? 'Демонстрация'" :paused="videoPaused" :ended="ended" :ready="videoReady" :has-audio="Boolean(selectedStream?.hasAudio && !selectedStream.isLocal)" :muted="audioMuted || selectedAudioVolume === 0"
    @pause="toggleVideoPause" @audio="emit('toggleAudio');audioPlaybackBlocked && playFromGesture()" @expand="emit('update:expanded', true)" @close="clearViewing" />
    <div ref="stage" class="screen-stage" :class="{ 'screen-stage--waiting': !selectedStream }" @pointermove="revealStageControls" @pointerdown="revealStageControls">
      <p v-if="error" class="state state-error" role="alert">{{ error }}</p>
      <p v-if="ended" class="state" role="status">{{ mini ? 'Трансляция завершена' : 'Демонстрация завершена. Выберите другую вручную или вернитесь к участникам.' }}</p>
      <p v-else-if="selectedStream && !videoReady" class="state screen-loading-state" role="status">{{ mini ? 'Подключение…' : 'Получаем первый кадр демонстрации…' }}</p>
      <p v-else-if="!selectedId && cards.length === 0" class="state">Участники пока не показывают экран.</p>
      <p v-else-if="!selectedId" class="state">Выберите демонстрацию. Загружается только один выбранный поток.</p>
      <span v-if="videoPaused" class="screen-pause-label" role="status">Локальное воспроизведение приостановлено</span>
      <video ref="video" v-show="selectedId" class="screen-player" autoplay playsinline :muted="selectedStream?.isLocal ?? false" aria-label="Выбранная демонстрация" @loadedmetadata="refreshVideoQuality" @resize="refreshVideoQuality" @loadeddata="markVideoReady" @emptied="resetVideoFrame"></video>
      <div class="screen-stage-top">
        <span v-if="selectedStream" class="screen-stage-label"><span class="screen-stage-avatar" :style="{ backgroundColor: avatarBackground(selectedStream.accountId ?? selectedStream.participantId), color: avatarForeground(selectedStream.accountId ?? selectedStream.participantId) }" aria-hidden="true">{{ selectedStream.participantName.slice(0, 2).toLocaleUpperCase('ru-RU') }}</span>{{ selectedStream.isLocal ? 'Ваш экран' : `Экран ${selectedStream.participantName || 'участника'}` }}<b>ЭФИР</b><small v-if="selectedStream.isLocal && !selectedStream.hasAudio" title="Предпросмотр без звука">Без звука</small></span>
        <div v-if="!mini" class="screen-viewer-panels">
          <div class="screen-viewer-panel-toggles">
            <button v-if="cards.length > 1 || !selectedStream && cards.length" type="button" aria-controls="screen-viewer-auxiliary-panel" :aria-expanded="auxiliaryPanel === 'streams'" @click="togglePanel('streams', $event)">Трансляции · {{ cards.length }}</button>
            <button v-if="selectedStream && !selectedStream.isLocal && !ended" type="button" :aria-pressed="pinned" :aria-label="pinned ? 'Открепить просмотр' : 'Закрепить просмотр'" :title="pinned ? 'Открепить просмотр' : 'Закрепить просмотр'" @click="emit('togglePin')">
              <svg width="18" height="18" viewBox="0 0 24 24" :fill="pinned ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 3h10l-2 2v6l4 4H5l4-4V5ZM12 15v7"/></svg>
            </button>
            <button type="button" aria-controls="screen-viewer-auxiliary-panel" :aria-expanded="auxiliaryPanel === 'participants'" @click="togglePanel('participants', $event)">Участники · {{ participants.length + 1 }}<span> · Зрители · {{ screenWatcherIds.length }}</span></button>
          </div>
          <div v-show="auxiliaryPanel" id="screen-viewer-auxiliary-panel" class="screen-viewer-panel-content" :class="{ 'screen-viewer-panel-content--streams': auxiliaryPanel === 'streams', 'screen-viewer-panel-content--participants': auxiliaryPanel === 'participants', 'screen-viewer-panel-content--participants-multiple': auxiliaryPanel === 'participants' && participants.length > 1 }" role="region" :aria-label="auxiliaryPanel === 'participants' ? 'Участники голосового канала' : 'Демонстрации в канале'" :aria-hidden="!auxiliaryPanel" tabindex="-1">
            <button class="screen-viewer-panel-close" type="button" aria-label="Закрыть панель просмотра" @click="closePanel(true)">×</button>
            <ScreenViewerRail v-if="auxiliaryPanel === 'streams'" :cards="cards" :selected-id="selectedId" mode="popover" :show-return-to-voice="false" @select="select" />
            <ScreenViewerParticipantStrip v-if="auxiliaryPanel === 'participants'" :participants="participants" :screens="cards" :selected-id="selectedId" :screen-watcher-ids="screenWatcherIds" :self-account-id="selfAccountId" :self-deafened="deafened" :self-microphone-muted="selfMicrophoneMuted" :self-microphone-unavailable="selfMicrophoneUnavailable" :self-name="selfName" :self-speaking="selfSpeaking" :own-screen-sharing="Boolean(ownScreenSharing)" @open-participant-menu="(participant, anchor) => viewerEntry.menu(participant, anchor)" @open-participant-profile="(accountID, initiator) => viewerEntry.profile(accountID, initiator)" />
          </div>
        </div>
      </div>
      <div v-if="!mini && selectedStream" class="screen-stage-actions" :class="{ 'screen-stage-actions--visible': stageControlsVisible }" role="group" aria-label="Управление просмотром" @focusin="revealStageControls">
        <div v-if="selectedStream" class="stream-quality-row">
          <ScreenViewerAudioControl v-if="selectedStream.hasAudio && !selectedStream.isLocal" :adjustable="adjustable" :compact="compactViewerControls" :muted="audioMuted" :volume="selectedAudioVolume" @toggle="emit('toggleAudio');audioPlaybackBlocked&&playFromGesture()" @set-volume="emit('setAudioVolume', $event)" @volume-panel="revealStageControls" />
          <p v-if="audioMessage" class="stream-audio-status gc-sr-only" role="status">{{ audioMessage }}</p>
          <div class="stream-toolbar-actions">
            <button type="button" class="stream-tool-button stream-pause-button" :disabled="ended || !videoReady" :aria-label="videoPaused ? 'Продолжить локальное воспроизведение' : 'Приостановить локальное воспроизведение'" :title="videoPaused ? 'Продолжить локальное воспроизведение' : 'Приостановить локальное воспроизведение'" :aria-pressed="videoPaused" @click="toggleVideoPause"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-if="videoPaused" d="m8 4 12 8-12 8Z"/><path v-else d="M8 4v16M16 4v16"/></svg></button>
            <button class="screen-stage-action screen-stage-action--size" type="button" :aria-label="fullscreenActive ? 'Выйти из полноэкранного режима' : 'Включить полноэкранный режим'" :title="fullscreenActive ? 'Выйти из полноэкранного режима' : 'Включить полноэкранный режим'" @click="toggleFullscreen"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-if="fullscreenActive" d="M8 3v5H3M16 3v5h5M3 16h5v5M21 16h-5v5"/><path v-else d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/></svg><span>{{ fullscreenActive ? 'В окно' : 'На весь экран' }}</span></button>
            <button v-if="fullscreenActive || expanded" type="button" class="stream-tool-button stream-microphone-toggle" :class="{ 'is-muted': selfMicrophoneMuted || selfMicrophoneUnavailable || deafened }" :aria-label="microphoneActionLabel || (selfMicrophoneMuted || selfMicrophoneUnavailable || deafened ? 'Включить микрофон' : 'Выключить микрофон')" :title="microphoneActionLabel || (selfMicrophoneMuted || selfMicrophoneUnavailable || deafened ? 'Включить микрофон' : 'Выключить микрофон')" :aria-pressed="!selfMicrophoneMuted && !selfMicrophoneUnavailable && !deafened" :disabled="microphoneActionDisabled" @click="emit('toggleMicrophone')"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/><path v-if="selfMicrophoneMuted || selfMicrophoneUnavailable || deafened" d="m3 3 18 18"/></svg></button>
            <button v-if="fullscreenActive || expanded" type="button" class="stream-tool-button" aria-label="Выйти из голосового канала" title="Выйти из голосового канала" @click="emit('leave')"><svg class="voice-icon voice-icon--filled" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9c-3.16 0-6.1.91-8.42 2.44-.37.2-.58.53-.58.9v2.26c0 .47.33.87.78.98l2.74.68c.48.12.99-.1 1.24-.53l1.2-2.01c1.99-.46 4.05-.46 6.04 0l1.2 2.01c.25.42.76.65 1.24.53l2.74-.68c.45-.11.78-.51.78-.98v-2.26c0-.37-.21-.7-.58-.9C18.1 9.91 15.16 9 12 9Z"/></svg></button>
            <ScreenReceiverDiagnosticsPanel @toggle="revealStageControls" :actual-video-quality="actualVideoQuality" :has-audio="selectedStream.hasAudio" :is-local="Boolean(selectedStream.isLocal)" :metrics="receiverMetrics" :sampled-at="receiverSampledAt" :target-profile="selectedStream.targetProfile" :descriptor="selectedStream.descriptor" :metadata-receipt-key="selectedStream.id" :sender-diagnostics="selectedStream.isLocal ? sourceDiagnostics : undefined" :sender-telemetry="selectedStream.senderTelemetry" :profile-source="selectedStream.profileSource" :participant-name="selectedStream.participantName" :presented-fps="playbackFps" />
            <details v-if="ownScreenSharing" ref="moreActions" class="stream-more-actions" @toggle="revealStageControls"><summary class="stream-tool-button" aria-label="Дополнительные действия"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></summary><div class="stream-voice-return"><p class="gc-sr-only">{{ participantAudioMessage(deafened) }}</p><button type="button" @click="changeQuality">Качество трансляции</button></div></details>
            <button v-if="ownScreenSharing" type="button" class="stream-tool-button stream-stop-screen-button" aria-label="Остановить свою трансляцию" title="Остановить свою трансляцию" @click="emit('stopScreen')"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg><span>Остановить</span></button>
            <button class="stream-tool-button stream-return-to-participants" type="button" aria-label="К участникам" title="К участникам" @click="stopWatching"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg><span class="gc-sr-only">К участникам</span></button>
          </div>
        </div>
      </div>
      <DiagnosisPanel v-if="selectedStream" v-show="!mini && !videoPaused" :compact="!mini" :selected-id="selectedId" :ended="ended" :has-audio="selectedStream.hasAudio" :local="Boolean(selectedStream.isLocal)" :publisher-paused="videoPaused || Boolean(selectedStream.videoMuted)" :autoplay-blocked="playbackBlocked" :subscription-failed="error === 'Не удалось подписаться на демонстрацию.'" :stage-visible="stageVisible" :video-ready="videoReady" :presented-fps="playbackFps" :presented-frames="presentedFrames" :sampled-at="receiverSampledAt" :metrics="receiverMetrics" :source="sourceDiagnostics" @refresh="refreshReceiverMetrics" @retry="retry(false)" @auto-retry="retry(true)" @choose="clearViewing" />
      <p v-if="fullscreenFeedback" class="screen-fullscreen-feedback" role="status" aria-live="polite">{{ fullscreenFeedback }}</p>
      <p v-if="playbackFeedback" class="screen-fullscreen-feedback" role="status" aria-live="polite">{{ playbackFeedback }}</p>
    </div>
    <audio ref="audio" autoplay></audio>
  </section>
</template>
