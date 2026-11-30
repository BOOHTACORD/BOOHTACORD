import 'dart:async';

import 'package:uuid/uuid.dart';

import '../../../models.dart';
import '../../../services/voice_reconnect_policy.dart';
import '../lifecycle/controller.dart';
import 'recovery_terminal.dart';
import 'recovery_complete.dart';
import 'release_for_recovery.dart';
export 'cancel_recovery.dart';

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
      voiceRecoveryReleasedLeases.clear();
      return;
    }
    voiceRecoveryActive = true;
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
      voiceRecoveryTimer = null;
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
        voiceRecoveryIntentId ??= const Uuid().v4();
        voiceRecoveryIntentChannelId = channel.id;
        await admitVoice(channel, listenerOnly: listen, transfer: false);
        if (!current()) return;
        if (voiceRecoveryUnreleasedLease != null) {
          leaseToRelease = voiceRecoveryUnreleasedLease;
          voiceRecoveryIntentId = null;
          voiceRecoveryIntentChannelId = null;
          voiceRecoveryUnreleasedLease = null;
          previousLeaseReleased = false;
        }
        if (room != null &&
            voiceChannel?.id == channel.id &&
            (voicePhase == VoicePhase.connected ||
                voicePhase == VoicePhase.listener)) {
          await completeVoiceRecovery(restoreDeafen);
          return;
        }
        final terminalReason = recoveryAdmissionTerminalReason(
          lastVoiceAdmissionFailure,
        );
        if (terminalReason != null) {
          stop(
            'Автоматическое восстановление остановлено: канал или сессия недоступны.',
            terminalReason,
          );
          return;
        }
      }
      if (!current()) return;
      final delay = voiceLongRecoveryDelay(failures++);
      voiceRecoveryTelemetry.retry('network', delayMs: delay.inMilliseconds);
      voiceChannel = channel;
      voicePhase = VoicePhase.reconnecting;
      error = null;
      notifyListeners();
      voiceRecoveryTimer = Timer(delay, () => unawaited(attempt()));
    }

    disconnect.clearTransportForRecovery();
    voiceChannel = channel;
    voicePhase = VoicePhase.reconnecting;
    error = null;
    notifyListeners();
    voiceRecoveryTimer = Timer(
      const Duration(seconds: 1),
      () => unawaited(attempt()),
    );
  }
}
