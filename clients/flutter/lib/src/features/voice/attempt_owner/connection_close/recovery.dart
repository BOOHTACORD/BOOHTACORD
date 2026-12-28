part of '../controller.dart';

extension VoiceAutomaticRecovery on VoiceController {
  /// Retry only while the original account and voluntary channel intent exist.
  /// Each attempt uses the normal API path (ACL + fresh JWT), never transfer.
  void recoverVoiceChannel(
    GuildChannel channel, {
    required String? previousLease,
    required bool listen,
    required bool restoreDeafen,
  }) {
    cancelVoiceRecovery(retainReleasedLeases: true);
    final user = readUser();
    if (disposed || user == null || channel.admissionClosed) {
      _voiceRecoveryReleasedLeases.clear();
      return;
    }
    _voiceRecoveryActive = true;
    microphoneMuted = listen || audioActivationMode == AudioActivationMode.ptt;
    deafened = restoreDeafen;
    mutedBeforeDeafen = restoreDeafen;
    voiceRecoveryTelemetry.start();
    final generation = voiceRecoveryGeneration;
    final ticket = scope.capture();
    final accountId = user.accountId;
    var failures = 0;
    var leaseToRelease = previousLease;
    var previousLeaseReleased = leaseToRelease == null;
    bool current() =>
        voiceRecoveryActive &&
        !disposed &&
        voiceRecoveryGeneration == generation &&
        ticket.isActive &&
        readUser()?.accountId == accountId &&
        disconnect.notice?.source != 'server';

    void stop(String message, String reason) {
      if (!current()) return;
      terminateVoiceRecovery(message, reason);
    }

    Future<void> attempt() async {
      if (!current()) return;
      _voiceRecoveryTimer = null;
      voiceRecoveryTelemetry.attempt();
      if (channel.admissionClosed) {
        stop('Голосовой канал больше не доступен.', 'channel');
        return;
      }
      if (!previousLeaseReleased && leaseToRelease != null) {
        final release = await releaseForRecovery(this, leaseToRelease!);
        if (release == RecoveryRelease.released) previousLeaseReleased = true;
        if (release == RecoveryRelease.access ||
            release == RecoveryRelease.conflict) {
          stop(
            'Восстановление остановлено: доступ к голосовому каналу изменился.',
            release == RecoveryRelease.conflict ? 'conflict' : 'access',
          );
          return;
        }
      }
      if (!current()) return;
      if (previousLeaseReleased) {
        _voiceRecoveryIntentId ??= const Uuid().v4();
        _voiceRecoveryIntentChannelId = channel.id;
        await admitVoice(
          channel,
          listenerOnly: listen,
          transfer: false,
          restoreDeafen: restoreDeafen,
        );
        if (!current()) return;
        if (voiceRecoveryUnreleasedLease != null) {
          leaseToRelease = voiceRecoveryUnreleasedLease;
          _voiceRecoveryIntentId = null;
          _voiceRecoveryIntentChannelId = null;
          _voiceRecoveryUnreleasedLease = null;
          previousLeaseReleased = false;
        }
        if (room != null &&
            voiceChannel?.id == channel.id &&
            (voicePhase == VoicePhase.connected ||
                voicePhase == VoicePhase.listener)) {
          completeVoiceRecovery();
          return;
        }
        final cause = lastVoiceAdmissionFailure;
        final terminalReason = recoveryAdmissionTerminalReason(cause);
        if (terminalReason != null && cause != null) {
          stop(
            'Восстановление остановлено. ${_admissionText(cause)}',
            terminalReason,
          );
          return;
        }
      }
      if (!current()) return;
      final delay = voiceLongRecoveryDelay(failures++);
      voiceRecoveryTelemetry.retry('network', delayMs: delay.inMilliseconds);
      _voiceChannel = channel;
      _voicePhase = VoicePhase.reconnecting;
      error = null;
      notifyListeners();
      _voiceRecoveryTimer = Timer(delay, () => unawaited(attempt()));
    }

    _disconnect.clearTransportForRecovery();
    _voiceChannel = channel;
    _voicePhase = VoicePhase.reconnecting;
    error = null;
    notifyListeners();
    _voiceRecoveryTimer = Timer(
      const Duration(seconds: 1),
      () => unawaited(attempt()),
    );
  }
}
