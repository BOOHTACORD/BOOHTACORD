import { createApp, defineComponent, h, reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import ScreenShareSetupDialog from '../../src/voice/ScreenShareSetupDialog.vue'
import ScreenDiagnosticsPanel from '../../src/voice/ScreenDiagnosticsPanel.vue'
import ScreenReceiverDiagnosticsPanel from '../../src/voice/ScreenReceiverDiagnosticsPanel.vue'
import DiagnosisPanel from '../../src/voice/viewer_diagnosis/Panel.vue'
import ScreenViewer from '../../src/voice/ScreenViewer.vue'
import VoiceParticipantVolumes from '../../src/voice/VoiceParticipantVolumes.vue'
import type { ScreenViewerCard } from '../../src/voice/screen_viewer_controller'
import type { VoiceVolumeParticipant } from '../../src/voice/voice_volume_controls'
import type { ScreenDiagnostics } from '../../src/voice/screen_diagnostics'
import type { ReceivedScreenTelemetry } from '../../src/voice/screen_receiver_telemetry'
import { useScreenReceiverDiagnostics } from '../../src/voice/use_screen_receiver_diagnostics'
import { useAuthorDirectory } from '../../src/identity/author_directory'
import { replaceScreenPreviewParticipantLeases } from '../../src/voice/screen_preview/participant_leases'
import { screenPreviewCardVisibility } from '../../src/voice/screen_preview/visibility'
import '../../src/style.css'
const params = new URLSearchParams(location.search)
document.documentElement.style.fontSize = params.get('scale') === '200' ? '200%' : params.get('scale') === '150' ? '150%' : '100%'
if (params.has('unsupported')) Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true })
const events: unknown[] = []
const state = reactive({ open: true, expanded: false, selectedId: params.has('unselected') ? null : (params.has('watching-remote') || params.has('remote-audio') ? 'remote-screen' : 'local-screen') as string | null, profile: params.get('profile') ?? 'P1080_60', source: 'ACTIVE', fps: 1, sampledAt: null as number | null, hasAudio: false, audioMuted: false, microphoneMuted: true })
const viewerScreens = ref<ScreenViewerCard[]>([
  { accountId: 'local-user', hasAudio: false, id: 'local-screen', isLocal: true, participantId: 'local-user', participantName: 'Локальная трансляция', ...(params.has('preview-unavailable') ? { thumbnailUrl: '/broken-screen-preview.svg' } : params.has('no-thumbnail') ? {} : { thumbnailUrl: '/screen-preview.svg' }) },
  { accountId: 'member-sharing', hasAudio: true, id: 'remote-screen', isLocal: false, participantId: 'member-sharing', participantName: 'Участник показывает экран', targetProfile: '1080p · 60 FPS', ...(params.has('preview-unavailable') ? { thumbnailUrl: '/broken-screen-preview.svg' } : params.has('no-thumbnail') ? {} : { thumbnailUrl: '/screen-preview.svg' }) },
  ...(params.has('eight-streams') ? Array.from({ length: 6 }, (_, index) => ({
    accountId: `member-${index + 3}`, hasAudio: false, id: `screen-${index + 3}`, isLocal: false, participantId: `member-${index + 3}`,
    participantName: `Участник с длинным именем ${index + 3}`, targetProfile: index % 2 ? '720p · 30 FPS' : undefined,
    ...(params.has('preview-unavailable') ? { thumbnailUrl: '/broken-screen-preview.svg' } : params.has('no-thumbnail') ? {} : { thumbnailUrl: '/screen-preview.svg' }),
  })) : []),
])
replaceScreenPreviewParticipantLeases([['participant-card-sharing', 'fixture-preview-lease']])
Object.assign(window, { __screenUI: {
  events, patch: (value: object) => Object.assign(state, value), isPreviewVisible: () => screenPreviewCardVisibility.isVisible('fixture-preview-lease'),
  closeStream: (id: string) => { viewerScreens.value = viewerScreens.value.filter((stream) => stream.id !== id); if (state.selectedId === id) state.selectedId = null },
} })
const diagnostics = (): ScreenDiagnostics => ({
  ...(params.has('sender') ? {
    sampledAt: Date.now(), collectionState: 'active' as const,
    selectedLayer: { id: 'synthetic', state: 'ACTIVE' as const, captureWidth: 1920, captureHeight: 654,
      capturedFramesPerSecond: state.fps, framesPerSecond: state.fps, windowMs: 1000, bitrateBps: null,
      retransmittedBps: null, nackPerSecond: null, pliPerSecond: null, firPerSecond: null, encodeMsPerFrame: null,
      packetLossPercent: null, roundTripTimeMs: 42 },
  } : {}),
  source: state.source as ScreenDiagnostics['source'], audioTrack: 'ABSENT', connectionQuality: 'GOOD', measured: { width: 1920, height: 654, framesPerSecond: state.fps }, roundTripTimeMs: 42 })
const telemetryReceivedAt = performance.now()
const telemetryServerReceivedAt = new Date().toISOString()
const fixtureSenderTelemetry: ReceivedScreenTelemetry | undefined = params.has('sender-telemetry') ? {
  ownerLeaseId: '11111111-1111-4111-8111-111111111111', serverReceivedAt: telemetryServerReceivedAt, serverReceivedAtMs: Date.parse(telemetryServerReceivedAt), receivedAtMonotonicMs: telemetryReceivedAt,
  envelope: {
    schema_version: 1, media_session_id: 'session-fixture', publication_generation: 1, platform: 'android', client_kind: 'flutter', capability_version: 1, sequence: 2,
    capture: {
      width: { value: 1920, availability: 'measured', provenance: 'sender_measured' },
      height: { value: 1080, availability: 'measured', provenance: 'sender_measured' },
      fps: { value: 30, availability: 'measured', provenance: 'sender_measured' },
    },
    encode: {
      fps: { value: 29, availability: 'measured', provenance: 'sender_measured' },
      bitrate_bps: { value: 4_000_000, availability: 'configured_only', provenance: 'configured' },
    },
    transport: {
      packet_loss_percent: { availability: 'not_exposed', provenance: 'unavailable' },
      rtt_ms: { availability: 'not_exposed', provenance: 'unavailable' },
      quality_limitation_reason: { value: 'none', availability: 'measured', provenance: 'sender_measured' },
    },
  },
} : undefined
const viewerParticipants: VoiceVolumeParticipant[] = [
  { accountId: 'member-speaking', id: 'member-speaking', microphoneMuted: false, name: 'Участник говорит', speaking: true, volume: 100 },
  { accountId: 'member-sharing', id: 'member-sharing', microphoneMuted: true, name: 'Участник показывает экран', speaking: false, volume: 100 },
  ...(params.has('four-participants') ? [{ accountId: 'member-four', id: 'member-four', microphoneMuted: false, name: 'Дополнительный участник с длинным именем', speaking: false, volume: 100 }] : []),
  ...(params.has('six-participants') ? Array.from({ length: 3 }, (_, index) => ({ accountId: `member-six-${index}`, id: `member-six-${index}`, microphoneMuted: index % 2 === 0, name: `Участник шесть ${index + 1}`, speaking: false, volume: 100 })) : []),
  ...(params.has('twenty-participants') ? Array.from({ length: 17 }, (_, index) => ({ accountId: `member-twenty-${index}`, id: `member-twenty-${index}`, microphoneMuted: index % 2 === 0, name: `Участник с длинным именем ${index + 1}`, speaking: false, volume: 100 })) : []),
]
const fixtureViewerParticipants = params.has('single-participant') ? [] : viewerParticipants
const pinia = createPinia()
const authors = useAuthorDirectory(pinia)
authors.acceptOwnProfile({ account_id: 'local-user', login: 'local', display_name: 'Локальный участник', role: 'MEMBER', avatar_url: '/avatar', profile_revision: 2 })
authors.acceptOwnProfile({ account_id: 'member-speaking', login: 'speaker', display_name: 'Участник говорит', role: 'MEMBER', avatar_url: '/avatar', profile_revision: 3 })
authors.acceptOwnProfile({ account_id: 'member-sharing', login: 'sharing', display_name: 'Участник показывает экран', role: 'MEMBER' })
authors.acceptOwnProfile({ account_id: 'participant-card-sharing', login: 'sharing-card', display_name: 'Pistol121_android', role: 'MEMBER', avatar_url: '/avatar', profile_revision: 4 })
const participantCardScreens: ScreenViewerCard[] = [
  { accountId: 'participant-card-sharing', hasAudio: true, id: 'remote-screen', isLocal: false, participantId: 'participant-card-sharing', participantName: 'Pistol121_android', ...(params.has('no-profile') ? {} : { targetProfile: '1080p · 60 FPS' }), ...(params.has('no-thumbnail') ? {} : { thumbnailUrl: '/synthetic-screen.svg' }) },
]
const listenerParticipantCards = () => h('main', { class: 'voice-room', style: 'box-sizing:border-box;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px' }, [
  h('header', { style: 'width:min(100%,792px);margin-bottom:24px' }, [
    h('h1', { style: 'margin:0;font-size:1rem' }, 'Режим слушателя'),
    h('p', { style: 'margin:4px 0 0;color:var(--gc-text-muted);font-size:var(--gc-text-caption)' }, '2 участника · 1 демонстрация экрана'),
  ]),
  h(VoiceParticipantVolumes, {
    error: null,
    participants: [{ accountId: 'participant-card-sharing', id: 'participant-card-sharing', microphoneMuted: !params.has('unmuted'), name: 'Pistol121_android', speaking: false, volume: 100 }],
    screenStreams: participantCardScreens,
    selectedScreenStreamId: params.has('watching') ? 'remote-screen' : null,
    screenWatcherIds: params.has('watching') ? ['participant-card-sharing'] : [],
    selfAccountId: 'local-user',
    selfName: 'Pistol121',
    selfDeafened: params.has('deafened'),
    selfMicrophoneMuted: !params.has('unmuted'),
    selfMicrophoneUnavailable: false,
    selfSpeaking: false,
    onWatchScreen: (id: string) => events.push({ watchScreen: id }),
  }),
])
const IntermittentDiagnosis = defineComponent({
  setup() {
    let readCount = 0
    const selected = ref<ScreenViewerCard | null>({
      id: 'intermittent-screen', hasAudio: true, participantId: 'a', participantName: 'A',
      readReceiverStats: async () => {
        readCount += 1
        if (readCount % 8 !== 1) return undefined
        return { timestamp: Date.now(), framesDecoded: readCount * 30, framesDropped: 0, bytesReceived: readCount * 1024 }
      },
    })
    const { metrics, sampledAt } = useScreenReceiverDiagnostics(selected, () => false)
    return () => h(DiagnosisPanel, {
      selectedId: 'intermittent-screen', ended: false, hasAudio: true, local: false,
      videoReady: true, presentedFps: 30, presentedFrames: 30, sampledAt: sampledAt.value, metrics: metrics.value,
    })
  },
})
const viewerStrip = () => h('section', { class: ['voice-room', state.expanded && 'voice-room--screen-expanded'], style: `height:${params.get('height') ?? '760'}px` }, [
  h(ScreenViewer, {
    audioMuted: state.audioMuted,
    cards: params.has('single-stream') ? (state.selectedId ? viewerScreens.value.filter(card => card.id === state.selectedId) : viewerScreens.value.slice(0, 1)) : viewerScreens.value,
    deafened: false,
    ended: false,
    error: params.has('subscription-error') ? 'Не удалось подписаться на демонстрацию.' : null,
    expanded: state.expanded,
    mini: false,
    ownScreenSharing: !params.has('watching-remote'),
    pinned: false,
    participants: fixtureViewerParticipants,
    screenWatcherIds: params.has('single-participant') ? [] : params.has('watching-remote') ? ['local-user', 'member-speaking'] : ['member-speaking'],
    selfAccountId: 'local-user',
    selfMicrophoneMuted: state.microphoneMuted,
    selfMicrophoneUnavailable: false,
    selfName: 'Очень длинное имя владельца трансляции для проверки ширины',
    selfSpeaking: false,
    selectedAudioVolume: 100,
    selectedId: state.selectedId,
    sourceDiagnostics: diagnostics(),
    onToggleAudio: () => { state.audioMuted = !state.audioMuted },
    onToggleMicrophone: () => { events.push('microphone'); state.microphoneMuted = !state.microphoneMuted },
    onStopScreen: () => events.push('stop-screen'),
    onClear: () => { events.push('clear'); state.selectedId = null },
    'onUpdate:expanded': (expanded: boolean) => { state.expanded = expanded },
    onSelect: (id: string) => { events.push({ select: id }); state.selectedId = id },
  }),
])
createApp({ render: () => params.has('participant-cards') ? listenerParticipantCards() :
  params.has('viewer-strip') || params.has('viewer-controls') ?
  h('main', { style: 'width:100%;padding:0' }, [viewerStrip()]) :
  h('main', { style: 'padding:16px;max-width:720px;margin:auto' }, [
    h('h1', { style: 'font-size:1rem' }, 'Проверка демонстрации'),
    params.has('diagnosis-flapping') ? h(IntermittentDiagnosis) :
    params.has('diagnosis-local') ? h(DiagnosisPanel, { selectedId: 'local-screen', ended: false, hasAudio: false, local: true, videoReady: true, presentedFps: 30, presentedFrames: 900, sampledAt: null, metrics: null }) :
    params.has('diagnosis') ? h(DiagnosisPanel, { selectedId: 'synthetic:screen', ended: false, hasAudio: state.hasAudio, local: false, videoReady: true, presentedFps: 30, presentedFrames: 900, sampledAt: state.sampledAt, metrics: null }) :
    params.has('sender') ? h(ScreenDiagnosticsPanel, { diagnostics: diagnostics(), profile: state.profile === 'null' ? null : state.profile as any, onRefresh: () => events.push('refresh') }) :
    params.has('receiver') ? h(ScreenReceiverDiagnosticsPanel, {
      actualVideoQuality: '1920 × 654 · 1 FPS', hasAudio: false, isLocal: false,
      metrics: params.has('receiver-measured') ? {
        bitrateKbps: 1_500, decodedFps: 30, droppedFrames: 2, jitterMs: 7,
        packetsLost: 5, packetLossPercent: 0.5, packetLossWindowMs: 10_000, rttMs: 42,
      } : null,
      sampledAt: params.has('receiver-measured') ? Date.now() : null,
      senderTelemetry: fixtureSenderTelemetry,
      targetProfile: '1080p · 60 FPS', participantName: 'Synthetic QA',
    }) : [
      h('button', { id: 'opener', onClick: () => { state.open = true } }, 'Показать экран'),
      state.open ? h(ScreenShareSetupDialog, { initialProfile: state.profile as any, updating: params.has('updating'), onCancel: () => { events.push('cancel'); state.open = false }, onStart: (profile: string, mode: string) => { events.push({ profile, mode, activation: navigator.userActivation.isActive }); state.open = false } }) : null,
    ],
  ]) }).use(pinia).mount('#app')
