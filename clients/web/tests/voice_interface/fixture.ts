import { createApp, h, reactive, watch } from 'vue'
import { createPinia } from 'pinia'
import WorkspaceMain from '../../src/workspace/WorkspaceMain.vue'
import { createVoiceVolumeControls } from '../../src/voice/participant_volume/controls'
import { createParticipantVolumeSurfaceActions } from '../../src/voice/participant_volume/surface_actions'
import { VoiceVolumePreferences } from '../../src/voice/participant_volume/preferences'
import type { VoiceVolumeSession } from '../../src/voice/voice_volume_controls'
import VoiceDock from '../../src/voice/VoiceDock.vue'
import { browserSupportsTouchPtt } from '../../src/voice/touch_ptt'
import WorkspaceMembersPanel from '../../src/workspace/WorkspaceMembersPanel.vue'
import { useAuthorDirectory } from '../../src/identity/author_directory'
import type { VoiceDisconnectNotice } from '../../src/voice/disconnect_notice/model'
import type { VoiceConnectionState, ScreenShareState } from '../../src/voice/connection_store'
import type { VoiceActivationMode } from '../../src/voice/activation_store'
import type { ScreenViewerCard } from '../../src/voice/screen_viewer_controller'
import descriptors from '../../../../contracts/screen-share-profile-v1.fixtures.json'
import '../../src/style.css'

const params = new URLSearchParams(location.search)
document.documentElement.style.fontSize = params.get('scale') === '200' ? '200%' : '100%'
const channel = { id: 'voice-fixture', name: 'Общая голосовая комната', kind: 'VOICE' as const, position: 0, admissionClosed: false }
const initialMode = params.get('mode') === 'PTT' ? 'PTT' : 'VAD'
const state = reactive({ state: 'CONNECTED' as VoiceConnectionState, active: true, recovering: false, transferRequired: false, joinOutcome: null as import('../../src/voice/connection_state/join_error').VoiceJoinOutcome | null, muted: initialMode === 'PTT', pttPressed: false, deafened: false, denied: false, deafenChanging: false, audioPlaybackBlocked: false, mode: initialMode as VoiceActivationMode, screen: 'IDLE' as ScreenShareState, selected: null as string | null, error: null as string | null, screenNotice: null as string | null, notice: null as VoiceDisconnectNotice | null, voiceVolumeParticipants: [{ id: 'peer', accountId: 'peer', name: 'Тестовый участник', microphoneMuted: false, speaking: false, volume: 100 }] })
const events: string[] = []
// Packet-2 acceptance hosts the real packet-1 guarded volume stack: exact target admission, the
// real gain callback and plantable per-account preference storage (failStorage + flushVolumes).
const gainEvents: { id: string; percent: number }[] = []
const cardListeners = new Set<() => void>()
const volumeSession = {
  participantCards: () => ({
    cards: () => state.voiceVolumeParticipants,
    onChange: (listener: () => void) => { cardListeners.add(listener); return () => { cardListeners.delete(listener) } },
  }),
  remoteVoices: () => ({
    isSpeaking: () => false,
    setVolume: (id: string, percent: number) => {
      const participant = state.voiceVolumeParticipants.find(candidate => candidate.id === id)
      if (participant) participant.volume = percent
      gainEvents.push({ id, percent })
    },
  }),
  screenViewer: () => null,
}
const storedVolumes = new Map<string, string>()
let storageFails = false
let viewerAccount = 'self'
const volumeControls = createVoiceVolumeControls(volumeSession as unknown as VoiceVolumeSession, async () => ({ accountId: viewerAccount }), new VoiceVolumePreferences({
  getItem: (key: string) => storedVolumes.get(key) ?? null,
  setItem: (key: string, value: string) => { if (storageFails) throw new Error('fixture storage failure'); storedVolumes.set(key, value) },
}))
const volumeSurface = createParticipantVolumeSurfaceActions(() => volumeControls)
watch(() => state.voiceVolumeParticipants, () => { for (const listener of [...cardListeners]) listener() })
void volumeControls.start()
function toggleMicrophone() { events.push('microphone'); state.muted = !state.muted }
function setTouchPttPressed(pressed: boolean) { events.push(pressed ? 'ptt:press' : 'ptt:release'); state.pttPressed = pressed; state.muted = !pressed }
function toggleDeafen() { events.push('deafen'); state.deafened = !state.deafened }
function leave() { events.push('leave'); state.state = 'LEAVING' }
function startScreen() { events.push('startScreen'); state.screen = 'STARTING' }
function stopScreen() { events.push('stopScreen'); state.screen = 'STOPPING' }
function resumeAudioPlayback() { events.push('resumeAudioPlayback') }
const cards: ScreenViewerCard[] = [{ id: 'screen-peer', participantId: 'peer', participantName: 'Тестовый участник', isLocal: false, hasAudio: false }]
if (params.get('preview') === 'full') {
  cards[0].targetProfile = '1080p · 60 FPS'
  cards[0].descriptor = { ...descriptors.validDescriptor, mode: 'motion' } as ScreenViewerCard['descriptor']
}
const pinia = createPinia()
const authors = useAuthorDirectory(pinia)
authors.acceptOwnProfile({ account_id: 'self', login: 'self', display_name: 'Тестовый клиент', role: 'MEMBER', avatar_url: '/avatar', profile_revision: 2 })
authors.acceptOwnProfile({ account_id: 'peer', login: 'peer', display_name: 'Тестовый участник', role: 'MEMBER', avatar_url: '/avatar', profile_revision: 3 })
Object.assign(window, { __voiceFixture: { patch: (patch: Partial<typeof state>) => Object.assign(state, patch), events, gainEvents, storedVolumes, failStorage: (value: boolean) => { storageFails = value }, flushVolumes: () => volumeControls.flush(), switchViewer: async (accountId: string) => { viewerAccount = accountId; await volumeControls.stop(); await volumeControls.start() } } })
const renderDock = () => h(VoiceDock, { channel: state.active ? channel : null, activeSession: state.active, error: state.error, joinOutcome: state.joinOutcome, notice: state.notice, activationMode: state.mode, touchPttEnabled: params.get('touchPtt') === '1' || browserSupportsTouchPtt(), setTouchPttPressed, deafened: state.deafened, deafenChanging: state.deafenChanging, microphoneMuted: state.muted, microphonePermissionDenied: state.denied, audioPlaybackBlocked: state.audioPlaybackBlocked, screenShareState: state.screen, connectionQuality: 'GOOD', pingMs: 42, participantCount: 2, // #965 packet 8: mirrors the WorkspaceApp root mapping so a recovery re-admission reaches the dock as RECONNECTING, never as a fresh join.
      state: state.recovering ? 'RECONNECTING' : state.state, onLeave: leave, onStartScreen: startScreen, onStopScreen: stopScreen, onToggleMicrophone: toggleMicrophone, onToggleDeafen: toggleDeafen, onResumeAudio: resumeAudioPlayback })
createApp({ render: () => h('div', { class: 'app-shell', style: 'display:grid;grid-template-columns:280px minmax(0,1fr);height:100dvh' }, [
  h('aside', { class: params.has('closed') ? 'sidebar' : 'sidebar is-open', style: 'position:relative;width:280px;transform:none;min-width:0;z-index:1' }, [
    h('h1', { style: 'padding:16px;font-size:1rem' }, 'BOOHTACORD'),
    params.has('participants')
      ? h('div', { 'data-testid': 'dock-participants', style: 'flex:1;min-height:48px;padding:12px' }, 'Участники · Тестовый участник')
      : h('div', { style: 'flex:1' }),
    params.has('members') ? h(WorkspaceMembersPanel, { activeVoiceChannel: state.active && state.state !== 'LEAVING' ? channel : null, selectedVoiceChannel: channel, participants: volumeControls.participants.value, presenceResolver: (_id: string, fallback: any) => fallback, role: 'MEMBER', selfMicrophoneMuted: false, selfMicrophoneUnavailable: false, selfName: 'Тестовый клиент', open: true, modal: false, style: 'position:relative;width:100%', onSetVolume: (participant: any, volume: number) => volumeSurface.set(participant, volume), onRestoreVolume: (participant: any) => volumeSurface.restore(participant), onResetVolume: (participant: any) => volumeSurface.reset(participant) }) : null,
    !state.active && !state.recovering && !['JOINING', 'RECONNECTING', 'LEAVING'].includes(state.state) ? renderDock() : null,
  ]),
  h('main', { class: 'main', style: 'min-width:0' }, [h(WorkspaceMain, {
    accountId: 'self', activeVoiceChannel: state.active ? channel : null, channel, directMessage: null, panel: 'none',
    selfDisplayName: 'Тестовый клиент', navOpen: false, membersOpen: false, showMembers: false, activationMode: state.mode,
    selectedScreenProfile: 'P1080_30', leaveVoice: leave, startScreen,
    joinVoice: (_id: string, _transfer?: boolean, mode?: string) => { events.push(mode === 'listener' ? 'listener' : 'join'); state.recovering = false; state.state = 'JOINING' },
    voiceRoster: { channelId: channel.id, revision: 1, participants: [] },
    voiceConnection: {
      ...state, active: state.active ? { channelId: channel.id } : null,
      disconnectNotice: state.notice, screenState: state.screen, selectedScreenStreamId: state.selected,
      screenError: null, screenDiagnostics: { audioTrack: 'UNKNOWN', connectionQuality: 'UNKNOWN', source: 'UNKNOWN', measured: null },
      screenProfile: null, screenViewerCards: state.screen === 'IDLE' ? [] : cards, selectedScreenAudioVolume: 100,
      screenAudioMuted: false, screenViewerEnded: false, screenViewerError: null, microphoneMuted: state.muted,
      microphonePermissionDenied: state.denied, selfSpeaking: false, toggleMicrophone, toggleDeafen, stopScreen,
      voiceVolumeError: volumeControls.error.value, voiceVolumeParticipants: volumeControls.participants.value,
      setParticipantVolume: volumeControls.setParticipantVolume, resetParticipantVolume: volumeControls.resetParticipantVolume,
      restoreParticipantVolume: volumeControls.restoreParticipantVolume,
    } as any,
  }, { voiceControls: renderDock })]),
]) }).use(pinia).mount('#app')

// A narrow viewport has no persistent desktop sidebar; the conversation trigger stays inside the main region.
if (innerWidth < 1024) {
  const shell = document.querySelector<HTMLElement>('.app-shell')!
  shell.style.gridTemplateColumns = 'minmax(0,1fr)'
  shell.style.gridTemplateRows = 'minmax(0,1fr) auto'
  const aside = document.querySelector<HTMLElement>('aside')!
  aside.style.cssText = 'position:relative;width:100%;transform:none;min-width:0;order:2;z-index:1'
  aside.querySelector('h1')!.remove()
  aside.style.display = params.has('members') ? 'flex' : 'none'
}
