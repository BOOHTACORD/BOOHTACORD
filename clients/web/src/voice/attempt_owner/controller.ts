/** Owns the coupled admission/connection transitions and captured resources.
 * SDK/API/media adapters receive private capabilities; UI receives only commands
 * and shallow read-only views. Room itself is never recursively proxied.
 */
import { computed, onScopeDispose, ref, shallowRef, shallowReadonly, watch, type Ref } from 'vue';
import { createVoiceDisconnectState, type VoiceDisconnectState } from '../disconnect_notice/state';
import type { RevocationContext } from '../disconnect_notice/revocation_context';
import { VoiceSession, type ActiveVoiceSession } from '../voice_session';
import type { ExplicitVoiceLeave, VoiceJoinRetryOwner, VoiceJoinTrigger } from '../voice_session_types';
import { createProcessingState } from '../connection_state/processing';
import { createConnectionStats } from '../connection_state/stats';
import { createVoiceMediaState } from '../connection_state/media';
import type { VoiceConnectionState } from '../connection_state/types';
import { createControllerOwnership } from '../controller_ownership/state';
import type { VoiceJoinMode, ScreenProfile } from '../livekit_gateway';
import { VoiceRecoveryLoop, type VoiceRecoveryTarget } from '../connection_state/recovery';
import { createRecoveryAttempt } from '../connection_state/recovery_attempt';
import { recoveryTerminalReason } from '../recovery_telemetry/reason';
import type { RecoveryReason } from '../recovery_telemetry/state';
import { cancelPendingRecoveryIntent } from '../room_admission/cancel_intent';
import { attemptBrowserAudioResume } from '../browser_resume/lifecycle';
import { journeyRecorder } from '../../telemetry/journey_intervals/runtime';
import type { Outcome } from '../../telemetry/journey_intervals/state';
import { unknownScreenDiagnostics, type ScreenDiagnostics } from '../screen_diagnostics';
import type { ScreenShareState } from '../screen_controls';
import { shouldRecoverVoiceDisconnect } from '../disconnect_recovery_reason';
import { voiceLeaseRevocationMessage, type VoiceLeaseRevocationReason } from '../voice_lease_revocation_reason';
import { VoiceRequestError } from '../admission_client';
import { voiceJoinErrorMessage, voiceJoinOutcome, type VoiceJoinOutcome } from '../connection_state/join_error';
export function createVoiceConnectionOwner() {
  const session = new VoiceSession();
  let disposed = false;
  const active = shallowRef<ActiveVoiceSession | null>(null);
  const audioPlaybackBlocked = ref(false);
  const error = ref<string | null>(null);
  const terminal = createVoiceDisconnectState();
  onScopeDispose(terminal.reset);
  const microphoneMuted = ref(false);
  const microphonePermissionDenied = ref(false);
  const deafened = ref(false);
  const transferRequired = ref(false);
  const { microphoneTrack, inputSelection, audioProcessingDiagnostics, refreshAudioProcessingDiagnostics, setAudioProcessing, switchAudioDevice, setInputDevice } = createProcessingState(session, active, microphoneMuted);
  const state = ref<VoiceConnectionState>('IDLE');
  const canJoin = computed(() => (state.value === 'IDLE' || state.value === 'ERROR') && terminal.notice.value?.reconnectAllowed !== false);
  const { voiceAudioDiagnostics, connectionQuality, pingMs } = createConnectionStats(active, state);
  const { screenError, screenNotice, screenDiagnostics, screenProfile, screenState, screenViewerError, screenViewerEnded, selectedScreenStreamId, refreshScreenDiagnostics, startScreen, stopScreen, screenViewer, refreshScreenWatchers, deafenChanging, toggleDeafen, setMicrophoneMuted, toggleMicrophone, volume, voiceVolumeParticipants, screenViewerCards, screenWatcherIds, ownerScreenWatcherIds } = createVoiceMediaState(session, active, state, error, deafened, microphoneMuted, microphonePermissionDenied, () => {
    if (state.value === 'LISTENER')
      state.value = 'CONNECTED';
  });
  const revocation = createVoiceConnectionRevocation({

    terminal,
    session,
    active,
    state,
    error,
    deafened,
    microphoneMuted,
    microphonePermissionDenied,
    screenDiagnostics,
    screenProfile,
    screenState,
    screenViewer,
    volume,
    refreshAudioProcessingDiagnostics
  });
  const ownership = createControllerOwnership(async () => {
    await revocation.disconnectLocal('TRANSFER');
    return !active.value;
  });
  let accountID: string | null = null;
  const bindControllerAccount = (id: string): Promise<void> => {
    if (disposed)
      return Promise.resolve();
    const next = id || null;
    let cancelled = Promise.resolve();
    if (accountID !== next) {
      // Every account boundary invalidates admission, not only recovery.
      // Complete captured cleanup before another account can join.
      terminal.reset();
      revocation.resetPending();
      if (recovery.active || active.value || state.value === 'JOINING') {
        cancelled = leaveInternal('other');
      }
      else {
        state.value = 'IDLE';
        error.value = null;
        transferRequired.value = false;
      }
      accountID = next;
    }
    ownership.bind(next);
    return cancelled;
  };
  watch(active, current => {
    audioPlaybackBlocked.value = current?.room.readAudioPlaybackAllowed?.() === false;
    if (!current && state.value !== 'JOINING')
      void ownership.release();
  });
  onScopeDispose(ownership.cancel);
  const { join: joinInternal, settled, lastFailure, joinOutcome } = createConnectionJoin({

    session,
    terminal,
    revocation,
    active,
    state,
    error,
    deafened,
    microphoneMuted,
    microphonePermissionDenied,
    canJoin,
    transferRequired,
    screenViewer,
    volume,
    refreshAudioProcessingDiagnostics,
    ownership
  });
  const serverDisconnected = () => terminal.notice.value?.source === 'server';
  const activeChannelId = () => active.value?.channelId;
  let recovery: VoiceRecoveryLoop;
  recovery = new VoiceRecoveryLoop(createRecoveryAttempt({

    serverDisconnected,
    activeChannelId,
    hasActive: () => Boolean(active.value),
    join: joinInternal,

    restoreDeafen: toggleDeafen,
    rememberLease: id => recovery.rememberReleasedLease(id),

    leaseId: () => terminal.leaseID,
    lastFailure,

    denyAccess: () => {
      state.value = 'ERROR';
      error.value = 'Восстановление остановлено: доступ к голосовому каналу изменился.';
    }
  }), () => {
    if (!active.value && terminal.notice.value?.source !== 'server') {
      state.value = 'RECONNECTING';
      error.value = null;
    }
  }, undefined, undefined, cancelPendingRecoveryIntent);
  const recovering = computed(() => (state.value === 'JOINING' || state.value === 'RECONNECTING') && recovery.active);
  onScopeDispose(() => recovery.cancel());
  watch(terminal.notice, notice => {
    if (notice?.source === 'server')
      recovery.terminate(recoveryTerminalReason(notice.reason));
  });
  installVoiceConnectionLifecycle(session, active, state, error, microphoneMuted, microphonePermissionDenied, deafened, screenDiagnostics, screenProfile, screenState, screenViewer, volume, refreshAudioProcessingDiagnostics, terminal, target => recovery.start(target), audioPlaybackBlocked);
  async function resumeAudioPlayback(): Promise<void> {
    const current = active.value;
    if (!current?.room.readAudioPlaybackAllowed || !current.room.startAudioPlayback)
      return;
    const allowed = await attemptBrowserAudioResume({
      readAudioPlaybackAllowed: current.room.readAudioPlaybackAllowed,
      startAudioPlayback: current.room.startAudioPlayback,
    });
    if (active.value === current)
      audioPlaybackBlocked.value = !allowed;
  }
  async function join(channelId: string, transfer = false, joinMode: VoiceJoinMode = 'with-microphone', trigger?: VoiceJoinTrigger): Promise<void> {
    if (disposed)
      return;
    if (recovery.active) {
      recovery.cancel('user');
      terminal.reset();
      if (state.value === 'JOINING' && !active.value) {
        const generation = terminal.generation;
        await ownership.cancelPending();
        await settled();
        // Leave or an account switch may have cancelled this manual join while recovery drained.
        if (disposed || generation !== terminal.generation)
          return;
      }
      if (!active.value) {
        state.value = 'IDLE';
        error.value = null;
      }
    }
    await joinInternal(channelId, transfer, joinMode, true, false, undefined, trigger);
  }
  async function leaveByUser(stopActivation: () => Promise<void>): Promise<void> {
    const target = active.value, generation = terminal.generation;
    const leaseId = target?.leaseId, room = target?.room;
    const connected = () => !recovery.active && !terminal.notice.value &&
      (state.value === 'CONNECTED' || state.value === 'LISTENER');
    const participantSid = connected() ? room?.readConnectedParticipantSid?.() : undefined;
    const current = () => !disposed && generation === terminal.generation && active.value === target &&
      target?.leaseId === leaseId && target?.room === room && !revocation.joinCancelled(leaseId ?? '');
    await stopActivation();
    if (!current()) return;
    const explicit = target && participantSid && connected() && room?.readConnectedParticipantSid?.() === participantSid
      ? { target, participantSid, current } : undefined;
    await leaveInternal('user', explicit);
  }
  async function leaveInternal(cancelReason: RecoveryReason, explicit?: ExplicitVoiceLeave): Promise<void> {
    const wasRecovering = recovery.active;
    recovery.cancel(cancelReason);
    if (wasRecovering && !active.value && state.value !== 'JOINING') {
      terminal.reset();
      state.value = 'IDLE';
      error.value = null;
      await ownership.release();
      return;
    }
    if (state.value === 'JOINING' && !active.value) {
      terminal.reset();
      state.value = 'LEAVING';
      await ownership.cancelPending();
      await settled();
      state.value = 'IDLE';
      error.value = null;
      transferRequired.value = false;
      return;
    }
    await leaveVoiceConnection({
      explicit,
      terminal,
      session,
      active,
      state,
      error,
      deafened,
      screenDiagnostics,
      screenProfile,
      screenState,
      screenViewer,
      volume,
      refreshAudioProcessingDiagnostics
    });
    const reason = revocation.takePostLeaveReason(active.value?.leaseId ?? '');
    if (reason && active.value)
      await revocation.revokeLease(active.value.leaseId, reason);
    if (!active.value)
      await ownership.release();
  }
  function leave(): Promise<void> {
    return leaveInternal('user');
  }
  function selectDisconnectChannel(id: string): void {
    if (recovery.active && recovery.channelId !== id) {
      recovery.cancel();
      terminal.reset();
      if (!active.value) {
        state.value = 'IDLE';
        error.value = null;
        void ownership.release();
      }
    }
    const old = terminal.notice.value;
    terminal.selectChannel(id);
    if (old && !terminal.notice.value) {
      revocation.resetPending();
      error.value = null;
    }
  }
  async function disconnectLocal(reason: Parameters<typeof revocation.disconnectLocal>[0]) {
    recovery.terminate(recoveryTerminalReason(reason));
    return revocation.disconnectLocal(reason);
  }
  async function revokeLease(id: string, reason: Parameters<typeof revocation.revokeLease>[1]) {
    if (recovery.active && reason === 'VOLUNTARY_LEAVE' &&
      (recovery.ownsReleasedLease(id) || (state.value === 'JOINING' && id === terminal.leaseID)))
      return false;
    const accepted = await revocation.revokeLease(id, reason);
    if (accepted)
      recovery.terminate(recoveryTerminalReason(reason));
    return accepted;
  }
  onScopeDispose(() => {
    disposed = true;
    // Scope teardown owns the same captured cleanup as explicit Leave.
    // Terminal reset above synchronously invalidates pending admission.
    void leaveInternal('other').catch(() => {
      // Leave records failure in the owner; teardown cannot throw outward.
    });
  });
  const publicTransferRequired = computed(() => transferRequired.value);
  const publicPhase = computed(() => state.value);
  const publicActive = computed(() => active.value ? shallowReadonly(active.value) : null);
  function setPushToTalkSession(target: Readonly<ActiveVoiceSession>, enabled: boolean): boolean {
    if (disposed || !active.value || target !== publicActive.value)
      return false;
    active.value.pushToTalk = enabled;
    return true;
  }
  const publicNotice = computed(() => terminal.notice.value ? shallowReadonly(terminal.notice.value) : null);
  return {

    recovering,
    joinOutcome: computed(() => state.value === 'ERROR' && error.value && !terminal.notice.value ? joinOutcome.value : null),
    setPushToTalkSession,
    bindControllerAccount,
    disconnectNotice: publicNotice,
    selectDisconnectChannel,
    resetAudioVolumes: volume.reset,
    active: publicActive,
    audioPlaybackBlocked,
    resumeAudioPlayback,
    voiceAudioDiagnostics,
    audioProcessingDiagnostics,
    inputSelection,
    setInputDevice,
    microphoneTrack,
    canJoin,
    clearScreenStream: screenViewer.clear,
    acceptScreenTelemetry: screenViewer.acceptSenderTelemetry,
    clearScreenTelemetry: screenViewer.clearSenderTelemetry,
    connectionQuality,
    deafenChanging,
    deafened,
    disconnectLocal,
    error,
    join,
    leave,
    leaveByUser,
    microphoneMuted,
    microphonePermissionDenied,
    pingMs,
    refreshScreenDiagnostics,
    refreshScreenWatchers,
    retryScreenStream: screenViewer.retry,
    revokeLease,
    screenDiagnostics,
    screenError,
    screenNotice,
    screenProfile,
    screenState,
    screenViewerCards,
    screenViewerEnded,
    screenViewerError,
    screenWatcherIds,
    ownerScreenWatcherIds,
    selectScreenStream: screenViewer.select,
    selectedScreenStreamId,
    screenAudioMuted: screenViewer.audioMuted,
    setAudioProcessing,
    setMicrophoneMuted,
    startScreen,
    state: publicPhase,
    stopScreen,
    switchAudioDevice,
    toggleDeafen,
    toggleMicrophone,
    toggleScreenAudio: () => screenViewer.toggleAudio(volume.selectedScreenVolume.value, volume.setScreenVolume),
    setScreenVolume: volume.setScreenVolume,
    transferRequired: publicTransferRequired,
    voiceVolumeError: volume.error,
    voiceVolumeParticipants,
    selfSpeaking: volume.selfSpeaking,
    selectedScreenAudioVolume: volume.selectedScreenVolume,
    setParticipantVolume: volume.setParticipantVolume,
    participantTarget: volume.participantTarget,
    restoreParticipantVolume: volume.restoreParticipantVolume,
    resetParticipantVolume: volume.resetParticipantVolume
  };
}
interface JoinContext {
  session: VoiceSession;
  terminal: VoiceDisconnectState;
  revocation: ReturnType<typeof createVoiceConnectionRevocation>;
  active: Ref<ActiveVoiceSession | null>;
  state: Ref<VoiceConnectionState>;
  error: Ref<string | null>;
  deafened: Ref<boolean>;
  microphoneMuted: Ref<boolean>;
  microphonePermissionDenied: Ref<boolean>;
  canJoin: Ref<boolean>;
  transferRequired: Ref<boolean>;
  screenViewer: {
    start(): void;
  };
  volume: {
    start(): Promise<void>;
  };
  refreshAudioProcessingDiagnostics(): void;
  ownership: ReturnType<typeof createControllerOwnership>;
}
function requiresTransfer(cause: unknown): cause is VoiceRequestError {
  return cause instanceof VoiceRequestError && cause.status === 409 && ['ACTIVE_VOICE_LEASE', 'ORIGIN_MEDIA_BUSY'].includes(cause.code ?? '');
}
export function createConnectionJoin(context: JoinContext) {
  const { session, terminal, revocation, active, state, error, deafened, microphoneMuted, microphonePermissionDenied, canJoin, transferRequired, screenViewer, volume, refreshAudioProcessingDiagnostics } = context;
  let pending: Promise<void> | null = null;
  let lastFailure: unknown = null;
  const joinOutcome = ref<VoiceJoinOutcome | null>(null);
  async function performJoin(channelId: string, transfer = false, joinMode: VoiceJoinMode = 'with-microphone', allowTransfer = true, recovering = false, intentId?: string, trigger?: VoiceJoinTrigger): Promise<void> {
    if (!recovering && !canJoin.value)
      return;
    lastFailure = null;
    joinOutcome.value = null;
    let transferForJoin = transfer;
    terminal.reset();
    revocation.resetPending();
    const generation = terminal.generation;
    const current = () => generation === terminal.generation && !revocation.joinCancelled(terminal.leaseID ?? '');
    state.value = 'JOINING';
    error.value = null;
    transferRequired.value = transferForJoin;
    try {
      if (!await context.ownership.claim(channelId, transferForJoin)) {
        if (!allowTransfer || transferForJoin || !await context.ownership.claim(channelId, true))
          throw new VoiceRequestError(409, 'ORIGIN_MEDIA_BUSY', context.ownership.otherChannelId.value ?? undefined);
        transferForJoin = true;
        transferRequired.value = true;
      }
      if (generation !== terminal.generation)
        return;
      let joined: ActiveVoiceSession;
      const retryOwner: VoiceJoinRetryOwner = trigger ? { trigger } : {};
      try {
        joined = await (intentId ? session.join(channelId, transferForJoin, joinMode, current, intentId, retryOwner) : session.join(channelId, transferForJoin, joinMode, current, undefined, retryOwner));
      }
      catch (cause) {
        if (transferForJoin || !allowTransfer || !requiresTransfer(cause))
          throw cause;
        transferForJoin = true;
        transferRequired.value = true;
        joined = await session.join(channelId, true, joinMode, current, undefined, retryOwner);
      }
      transferRequired.value = false;
      if (generation !== terminal.generation) {
        await session.revoke(joined.leaseId);
        return;
      }
      active.value = joined;
      terminal.bind(active.value.leaseId, active.value.channelId);
      const revokedReason = revocation.takeJoinRevocation(active.value.leaseId);
      if (revokedReason) {
        await revocation.revokeLease(active.value.leaseId, revokedReason);
        return;
      }
      refreshAudioProcessingDiagnostics();
      screenViewer.start();
      await volume.start();
      if (!active.value || terminal.notice.value?.source === 'server')
        return;
      deafened.value = false;
      microphoneMuted.value = active.value.microphone === 'MUTED';
      microphonePermissionDenied.value = active.value.microphone === 'LISTENER_PERMISSION_DENIED';
      state.value = active.value.microphone === 'PUBLISHED' ? 'CONNECTED' : 'LISTENER';
    }
    catch (cause) {
      lastFailure = cause;
      if (generation !== terminal.generation)
        return;
      joinOutcome.value = voiceJoinOutcome(cause, channelId);
      const cancelledReason = revocation.takeJoinRevocation(terminal.leaseID ?? '');
      active.value = null;
      deafened.value = false;
      microphoneMuted.value = false;
      microphonePermissionDenied.value = false;
      state.value = 'ERROR';
      transferRequired.value = false;
      if (cancelledReason && terminal.leaseID)
        terminal.server(terminal.leaseID, cancelledReason);
      error.value = terminal.notice.value?.message ?? (cancelledReason ? voiceLeaseRevocationMessage(cancelledReason) : voiceJoinErrorMessage(cause));
    }
    finally {
      if (generation === terminal.generation && !active.value)
        await context.ownership.release();
    }
  }
  function join(channelId: string, transfer = false, joinMode: VoiceJoinMode = 'with-microphone', allowTransfer = true, recovering = false, intentId?: string, trigger?: VoiceJoinTrigger): Promise<void> {
    if (pending)
      return pending;
    const current = performJoin(channelId, transfer, joinMode, allowTransfer, recovering, intentId, trigger).finally(() => {
      if (pending === current)
        pending = null;
    });
    pending = current;
    return current;
  }
  return {
    join, joinOutcome, settled: () => pending ?? Promise.resolve(), lastFailure: () => lastFailure
  };
}
interface Stoppable {
  stop(): void;
}
export function installVoiceConnectionLifecycle(session: Pick<VoiceSession, 'setConnectionObserver'>, active: Ref<ActiveVoiceSession | null>, state: Ref<VoiceConnectionState>, error: Ref<string | null>, microphoneMuted: Ref<boolean>, microphonePermissionDenied: Ref<boolean>, deafened: Ref<boolean>, screenDiagnostics: Ref<ScreenDiagnostics>, screenProfile: Ref<ScreenProfile | null>, screenState: Ref<ScreenShareState>, screenViewer: Stoppable, volume: Stoppable, refreshAudioProcessingDiagnostics: () => void, terminal?: VoiceDisconnectState, unexpectedDisconnect?: (target: VoiceRecoveryTarget) => void, audioPlaybackBlocked?: Ref<boolean>): void {
  let reconnect: ((outcome: Outcome) => void) | null = null;
  session.setConnectionObserver({
    admitted: (leaseID, channelID) => {
      reconnect?.('cancelled');
      reconnect = null;
      terminal?.bind(leaseID, channelID);
    },
    reconnecting: () => {
      if (active.value && state.value !== 'LEAVING' && !terminal?.notice.value) {
        reconnect ??= journeyRecorder.begin('reconnect_recovered');
        state.value = 'RECONNECTING';
        error.value = null;
      }
    },
    reconnected: () => {
      reconnect?.(active.value && !terminal?.notice.value ? 'completed' : 'cancelled');
      reconnect = null;
      if (active.value && !terminal?.notice.value)
        state.value = active.value.microphone === 'PUBLISHED' ? 'CONNECTED' : 'LISTENER';
    },
    audioPlaybackChanged: blocked => {
      audioPlaybackBlocked && (audioPlaybackBlocked.value = Boolean(active.value && blocked));
    },
    disconnected: (reason) => {
      reconnect?.('failed');
      reconnect = null;
      // Leave owns its completion. An SDK callback must not admit another join
      // while captured Room/lease cleanup is still in flight.
      if (state.value === 'LEAVING') return;
      const disconnected = active.value;
      const wasDeafened = deafened.value;
      const wasMuted = microphoneMuted.value;
      if (disconnected)
        terminal?.bind(disconnected.leaseId, disconnected.channelId);
      const isTransport = !terminal?.notice.value && shouldRecoverVoiceDisconnect(reason) && Boolean(disconnected && unexpectedDisconnect);
      if (!isTransport)
        terminal?.transport();
      screenViewer.stop();
      volume.stop();
      active.value = null;
      if (audioPlaybackBlocked)
        audioPlaybackBlocked.value = false;
      refreshAudioProcessingDiagnostics();
      deafened.value = false;
      microphoneMuted.value = false;
      microphonePermissionDenied.value = false;
      screenDiagnostics.value = unknownScreenDiagnostics();
      screenProfile.value = null;
      screenState.value = 'IDLE';
      state.value = isTransport ? 'RECONNECTING' : terminal?.notice.value?.source === 'local' ? 'IDLE' : 'ERROR';
      error.value = isTransport || terminal?.notice.value?.source === 'local' ? null : terminal?.notice.value?.message ?? 'Голосовое соединение не восстановлено. Подключитесь снова вручную.';
      if (isTransport && disconnected)
        unexpectedDisconnect?.({
          channelId: disconnected.channelId,
          leaseId: disconnected.leaseId,
          joinMode: disconnected.pushToTalk || disconnected.listenerOnly || disconnected.microphone !== 'PUBLISHED' || wasMuted || wasDeafened ? 'listener' : 'with-microphone',
          deafened: wasDeafened,
        });
    },
  });
}
interface LeaveContext {
  explicit?: ExplicitVoiceLeave;
  session: Pick<VoiceSession, 'leave' | 'active'>;
  active: Ref<ActiveVoiceSession | null>;
  state: Ref<VoiceConnectionState>;
  error: Ref<string | null>;
  deafened: Ref<boolean>;
  screenDiagnostics: Ref<ScreenDiagnostics>;
  screenProfile: Ref<ScreenProfile | null>;
  screenState: Ref<ScreenShareState>;
  screenViewer: {
    stop(): void;
  };
  volume: {
    stop(): void;
  };
  terminal?: VoiceDisconnectState;
  refreshAudioProcessingDiagnostics(): void;
}
export async function leaveVoiceConnection(context: LeaveContext): Promise<void> {
  const { session, active, state, error, deafened, screenDiagnostics, screenProfile, screenState, screenViewer, volume, refreshAudioProcessingDiagnostics } = context;
  if (!active.value || state.value === 'LEAVING')
    return;
  context.terminal?.bind(active.value.leaseId, active.value.channelId);
  context.terminal?.local();
  const leaving = active.value;
  state.value = 'LEAVING';
  error.value = null;
  try {
    screenViewer.stop();
    volume.stop();
    await session.leave(context.explicit);
    if (active.value && active.value !== leaving)
      return;
    active.value = null;
    refreshAudioProcessingDiagnostics();
    deafened.value = false;
    screenDiagnostics.value = unknownScreenDiagnostics();
    screenProfile.value = null;
    screenState.value = 'IDLE';
    state.value = context.terminal?.notice.value?.source === 'server' ? 'ERROR' : 'IDLE';
    error.value = context.terminal?.notice.value?.source === 'server' ? context.terminal.notice.value.message : null;
  }
  catch (cause) {
    if (active.value && active.value !== leaving)
      return;
    if (!session.active) {
      active.value = null;
      refreshAudioProcessingDiagnostics();
      deafened.value = false;
      screenState.value = 'IDLE';
      state.value = context.terminal?.notice.value?.source === 'server' ? 'ERROR' : 'IDLE';
      error.value = context.terminal?.notice.value?.source === 'server' ? context.terminal.notice.value.message : null;
      return;
    }
    state.value = 'ERROR';
    error.value = context.terminal?.notice.value?.source === 'server' ? context.terminal.notice.value.message : cause instanceof Error ? cause.message : 'Не удалось завершить голосовое подключение.';
  }
}
export function createVoiceConnectionRevocation(context: RevocationContext) {
  const { session, active, state, error, screenViewer, volume } = context;
  const terminal = context.terminal ?? createVoiceDisconnectState();
  let pendingLocalReason: VoiceLeaseRevocationReason | null = null;
  const pendingLeaseReasons = new Map<string, VoiceLeaseRevocationReason>();
  function takeJoinRevocation(leaseID: string): VoiceLeaseRevocationReason | null {
    const reason = pendingLocalReason ?? pendingLeaseReasons.get(leaseID) ?? null;
    pendingLocalReason = null;
    pendingLeaseReasons.clear();
    return reason;
  }
  function takePostLeaveReason(leaseID: string): VoiceLeaseRevocationReason | null {
    const reason = pendingLocalReason ?? pendingLeaseReasons.get(leaseID) ?? null;
    pendingLocalReason = null;
    pendingLeaseReasons.clear();
    return reason;
  }
  async function revokeLease(leaseID: string, reason: VoiceLeaseRevocationReason): Promise<boolean> {
    if (state.value === 'JOINING' && !active.value) {
      pendingLeaseReasons.set(leaseID, reason);
      terminal.server(leaseID, reason);
      if (pendingLeaseReasons.size > 16)
        pendingLeaseReasons.delete(pendingLeaseReasons.keys().next().value!);
      return false;
    }
    if (active.value?.leaseId !== leaseID) {
      if (active.value || !terminal.server(leaseID, reason))
        return false;
      state.value = 'ERROR';
      error.value = terminal.notice.value!.message;
      return true;
    }
    terminal.bind(leaseID, active.value.channelId);
    terminal.server(leaseID, reason);
    const generation = terminal.generation;
    if (state.value === 'LEAVING') {
      pendingLeaseReasons.set(leaseID, reason);
      return false;
    }
    state.value = 'LEAVING';
    screenViewer.stop();
    volume.stop();
    try {
      await session.revoke(leaseID);
      if (active.value && active.value.leaseId !== leaseID)
        return false;
      active.value = null;
      context.refreshAudioProcessingDiagnostics();
      context.deafened.value = false;
      context.microphoneMuted.value = false;
      context.microphonePermissionDenied.value = false;
      context.screenDiagnostics.value = unknownScreenDiagnostics();
      context.screenProfile.value = null;
      context.screenState.value = 'IDLE';
      state.value = generation === terminal.generation ? 'ERROR' : 'IDLE';
      error.value = generation === terminal.generation ? terminal.notice.value?.message ?? voiceLeaseRevocationMessage(reason) : null;
      return true;
    }
    catch (cause) {
      if (generation !== terminal.generation)
        return false;
      state.value = 'ERROR';
      error.value = terminal.notice.value?.message ?? (cause instanceof Error ? cause.message : 'Не удалось завершить локальное media-подключение.');
      return false;
    }
  }
  async function disconnectLocal(reason: VoiceLeaseRevocationReason): Promise<boolean> {
    if (state.value === 'JOINING' && !active.value) {
      pendingLocalReason = reason;
      return true;
    }
    if (state.value === 'LEAVING' && active.value) {
      pendingLocalReason = reason;
      return true;
    }
    const leaseID = active.value?.leaseId ?? terminal.leaseID;
    return leaseID ? revokeLease(leaseID, reason) : false;
  }
  function resetPending(): void {
    pendingLocalReason = null;
    pendingLeaseReasons.clear();
  }
  function joinCancelled(leaseID: string): boolean {
    return pendingLocalReason !== null || pendingLeaseReasons.has(leaseID) || terminal.notice.value?.source === 'server';
  }
  return {
    joinCancelled, resetPending, disconnectLocal, revokeLease, takeJoinRevocation, takePostLeaveReason
  };
}
