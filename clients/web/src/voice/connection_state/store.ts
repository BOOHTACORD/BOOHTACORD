import { defineStore } from 'pinia'
import { computed,onScopeDispose,ref,shallowRef,watch } from 'vue'
import { createVoiceDisconnectState } from '../disconnect_notice/state'
import { VoiceSession,type ActiveVoiceSession } from '../voice_session'
import { installVoiceConnectionLifecycle } from '../connection_lifecycle'
import { leaveVoiceConnection } from '../voice_connection_leave'
import { createVoiceConnectionRevocation } from '../voice_connection_revocation'
import { createProcessingState } from './processing'
import { createConnectionStats } from './stats'
import { createVoiceMediaState } from './media'
import { createConnectionJoin } from './join'
import type { VoiceConnectionState } from './types'
import { createControllerOwnership } from '../controller_ownership/state'
import type { VoiceJoinMode } from '../livekit_gateway'
import { VoiceRecoveryLoop } from './recovery'
import { createRecoveryAttempt } from './recovery_attempt'
import { recoveryTerminalReason } from '../recovery_telemetry/reason'
import { cancelPendingRecoveryIntent } from '../room_admission/cancel_intent'
import { attemptBrowserAudioResume } from '../browser_resume/lifecycle'
const session = new VoiceSession()

export const useVoiceConnectionStore = defineStore('voice-connection', () => {
  const active = shallowRef<ActiveVoiceSession | null>(null)
  const audioPlaybackBlocked = ref(false)
  const error = ref<string | null>(null)
  const terminal = createVoiceDisconnectState()
  onScopeDispose(terminal.reset)
  const microphoneMuted = ref(false)
  const microphonePermissionDenied = ref(false)
  const deafened = ref(false)
  const transferRequired = ref(false)
  const {microphoneTrack,inputSelection,audioProcessingDiagnostics,refreshAudioProcessingDiagnostics,setAudioProcessing,switchAudioDevice,setInputDevice}=createProcessingState(session,active,microphoneMuted)
  const state = ref<VoiceConnectionState>('IDLE')
  const canJoin = computed(() => (state.value === 'IDLE' || state.value === 'ERROR') && terminal.notice.value?.reconnectAllowed !== false)
  const {voiceAudioDiagnostics,connectionQuality,pingMs}=createConnectionStats(active,state)
  const {screenError,screenDiagnostics,screenProfile,screenState,screenViewerError,screenViewerEnded,selectedScreenStreamId,refreshScreenDiagnostics,startScreen,stopScreen,screenViewer,refreshScreenWatchers,deafenChanging,toggleDeafen,setMicrophoneMuted,toggleMicrophone,volume,voiceVolumeParticipants,screenViewerCards,screenWatcherIds,ownerScreenWatcherIds}=createVoiceMediaState(session,active,state,error,deafened,microphoneMuted,microphonePermissionDenied)
  const revocation = createVoiceConnectionRevocation({ terminal, session, active, state, error, deafened, microphoneMuted, microphonePermissionDenied, screenDiagnostics, screenProfile, screenState, screenViewer, volume, refreshAudioProcessingDiagnostics })
  const ownership=createControllerOwnership(async()=>{await revocation.disconnectLocal('TRANSFER');return !active.value})
  let accountID: string | null = null
  const bindControllerAccount = (id: string) => {
    const next = id || null
    if (accountID !== next) {
      if (recovery.active) {
        recovery.cancel()
        // Invalidate any in-flight HTTP/media join before another account
        // can inherit the old session's delayed response.
        terminal.reset()
        if (!active.value) { state.value = 'IDLE'; error.value = null }
        void ownership.cancelPending()
      }
      accountID = next
    }
    ownership.bind(next)
  }
  watch(active,current=>{
    audioPlaybackBlocked.value = current?.room.readAudioPlaybackAllowed?.() === false
    if(!current&&state.value!=='JOINING') void ownership.release()
  })
  onScopeDispose(ownership.cancel)

  const {join: joinInternal,settled,lastFailure}=createConnectionJoin({session,terminal,revocation,active,state,error,deafened,microphoneMuted,microphonePermissionDenied,canJoin,transferRequired,screenViewer,volume,refreshAudioProcessingDiagnostics,ownership})
  const serverDisconnected = () => terminal.notice.value?.source === 'server'
  const activeChannelId = () => active.value?.channelId
  let recovery: VoiceRecoveryLoop
  recovery = new VoiceRecoveryLoop(createRecoveryAttempt({
    serverDisconnected, activeChannelId, hasActive: () => Boolean(active.value), join: joinInternal,
    restoreDeafen: toggleDeafen, rememberLease: id => recovery.rememberReleasedLease(id),
    leaseId: () => terminal.leaseID, lastFailure,
    denyAccess: () => { state.value = 'ERROR'; error.value = 'Восстановление остановлено: доступ к голосовому каналу изменился.' },
  }), () => {
    if (!active.value && terminal.notice.value?.source !== 'server') {state.value='RECONNECTING';error.value=null}
  }, undefined, undefined, cancelPendingRecoveryIntent)
  const recovering = computed(() => (state.value === 'JOINING' || state.value === 'RECONNECTING') && recovery.active)
  onScopeDispose(() => recovery.cancel())
  watch(terminal.notice, notice => {if(notice?.source==='server')recovery.terminate(recoveryTerminalReason(notice.reason))})

  installVoiceConnectionLifecycle(session, active, state, error, microphoneMuted, microphonePermissionDenied, deafened, screenDiagnostics, screenProfile, screenState, screenViewer, volume, refreshAudioProcessingDiagnostics, terminal, target => recovery.start(target), audioPlaybackBlocked)

  async function resumeAudioPlayback(): Promise<void> {
    const current = active.value
    if (!current?.room.readAudioPlaybackAllowed || !current.room.startAudioPlayback) return
    const allowed = await attemptBrowserAudioResume({
      readAudioPlaybackAllowed: current.room.readAudioPlaybackAllowed,
      startAudioPlayback: current.room.startAudioPlayback,
    })
    if (active.value === current) audioPlaybackBlocked.value = !allowed
  }

  async function join(channelId:string,transfer=false,joinMode:VoiceJoinMode='with-microphone'):Promise<void> {
    if (recovery.active) {
      recovery.cancel('user')
      terminal.reset()
      if(state.value==='JOINING'&&!active.value){await ownership.cancelPending();await settled()}
      if(!active.value){state.value='IDLE';error.value=null}
    }
    await joinInternal(channelId,transfer,joinMode)
  }
  async function leave(): Promise<void> {
    const wasRecovering = recovery.active
    recovery.cancel('user')
    if(wasRecovering&&!active.value&&state.value!=='JOINING'){terminal.reset();state.value='IDLE';error.value=null;await ownership.release();return}
    if(state.value==='JOINING'&&!active.value){terminal.reset();state.value='LEAVING';await ownership.cancelPending();await settled();state.value='IDLE';error.value=null;transferRequired.value=false;return}
    await leaveVoiceConnection({ terminal, session, active, state, error, deafened, screenDiagnostics, screenProfile, screenState, screenViewer, volume, refreshAudioProcessingDiagnostics })
    const reason = revocation.takePostLeaveReason(active.value?.leaseId ?? '')
    if (reason && active.value) await revocation.revokeLease(active.value.leaseId, reason)
    if(!active.value) await ownership.release()
  }

  function selectDisconnectChannel(id: string): void { if(recovery.active&&recovery.channelId!==id){recovery.cancel();terminal.reset();if(!active.value){state.value='IDLE';error.value=null;void ownership.release()}}const old = terminal.notice.value; terminal.selectChannel(id); if (old && !terminal.notice.value) { revocation.resetPending(); error.value = null } }
  async function disconnectLocal(reason: Parameters<typeof revocation.disconnectLocal>[0]) {recovery.terminate(recoveryTerminalReason(reason));return revocation.disconnectLocal(reason)}
  async function revokeLease(id:string,reason:Parameters<typeof revocation.revokeLease>[1]) {
    if (recovery.active && reason === 'VOLUNTARY_LEAVE' &&
        (recovery.ownsReleasedLease(id) || (state.value === 'JOINING' && id === terminal.leaseID))) return false
    const accepted = await revocation.revokeLease(id,reason)
    if (accepted) recovery.terminate(recoveryTerminalReason(reason))
    return accepted
  }
  return { recovering, bindControllerAccount, disconnectNotice: terminal.notice, selectDisconnectChannel, resetAudioVolumes: volume.reset, active, audioPlaybackBlocked, resumeAudioPlayback, voiceAudioDiagnostics, audioProcessingDiagnostics, inputSelection, setInputDevice, microphoneTrack, canJoin, clearScreenStream: screenViewer.clear, acceptScreenTelemetry: screenViewer.acceptSenderTelemetry, clearScreenTelemetry: screenViewer.clearSenderTelemetry, connectionQuality, deafenChanging, deafened, disconnectLocal, error, join, leave, microphoneMuted, microphonePermissionDenied, pingMs, refreshScreenDiagnostics, refreshScreenWatchers, retryScreenStream: screenViewer.retry, revokeLease, screenDiagnostics, screenError, screenProfile, screenState, screenViewerCards, screenViewerEnded, screenViewerError, screenWatcherIds, ownerScreenWatcherIds, selectScreenStream: screenViewer.select, selectedScreenStreamId, screenAudioMuted: screenViewer.audioMuted, setAudioProcessing, setMicrophoneMuted, startScreen, state, stopScreen, switchAudioDevice, toggleDeafen, toggleMicrophone, toggleScreenAudio: () => screenViewer.toggleAudio(volume.selectedScreenVolume.value, volume.setScreenVolume), setScreenVolume: volume.setScreenVolume, transferRequired, voiceVolumeError: volume.error, voiceVolumeParticipants, selfSpeaking: volume.selfSpeaking, selectedScreenAudioVolume: volume.selectedScreenVolume, setParticipantVolume: volume.setParticipantVolume }
})
