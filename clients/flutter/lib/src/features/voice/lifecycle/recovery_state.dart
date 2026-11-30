import 'dart:async';

import '../recovery_telemetry/state.dart';

mixin VoiceRecoveryState {
  bool disposed = false;
  int operationRevision = 0;
  Timer? voiceRecoveryTimer;
  int voiceRecoveryGeneration = 0;
  bool voiceRecoveryActive = false;
  VoiceRecoveryTelemetry voiceRecoveryTelemetry = VoiceRecoveryTelemetry();
  String? voiceRecoveryUnreleasedLease;
  String? voiceRecoveryIntentId;
  String? voiceRecoveryIntentChannelId;
  final Set<String> voiceRecoveryReleasedLeases = <String>{};
  Object? lastVoiceAdmissionFailure;
}
