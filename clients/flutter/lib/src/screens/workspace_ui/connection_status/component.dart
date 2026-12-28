import 'dart:async';

import 'package:flutter/material.dart';

import '../../../features/voice/lifecycle/types.dart';
import '../../../features/voice/roster_state/controller.dart';
import '../../../theme.dart';

part 'status_card.dart';
part 'status_row.dart';

class WorkspaceConnectionStatus extends StatefulWidget {
  const WorkspaceConnectionStatus({
    super.key,
    required this.chatConnected,
    required this.chatConnecting,
    required this.voicePhase,
    this.voiceInDock = false,
    this.voiceStatusDismissedAfterLeave = false,
    required this.rosterPhase,
    required this.rosterRetained,
    required this.lastUpdatedAt,
    required this.rosterCanRetry,
    required this.onRetryChat,
    required this.onRetryRoster,
  });

  final bool chatConnected;
  final bool chatConnecting;
  final VoicePhase voicePhase;
  final bool voiceInDock;
  final bool voiceStatusDismissedAfterLeave;
  final VoiceRosterPhase rosterPhase;
  final bool rosterRetained;
  final DateTime? lastUpdatedAt;
  final bool rosterCanRetry;
  final VoidCallback onRetryChat;
  final VoidCallback onRetryRoster;

  @override
  State<WorkspaceConnectionStatus> createState() =>
      _WorkspaceConnectionStatusState();
}

class _WorkspaceConnectionStatusState extends State<WorkspaceConnectionStatus> {
  Timer? _ageTimer;
  DateTime _now = DateTime.now();

  bool get _visible {
    if (widget.chatConnected &&
        (widget.voiceStatusDismissedAfterLeave ||
            widget.voicePhase == VoicePhase.idle ||
            widget.voicePhase == VoicePhase.leaving)) {
      return false;
    }
    return !widget.chatConnected ||
        widget.rosterPhase != VoiceRosterPhase.fresh ||
        widget.voicePhase == VoicePhase.joining ||
        widget.voicePhase == VoicePhase.reconnecting ||
        widget.voicePhase == VoicePhase.error;
  }

  @override
  void initState() {
    super.initState();
    _syncAgeTimer();
  }

  @override
  void didUpdateWidget(covariant WorkspaceConnectionStatus oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncAgeTimer();
  }

  void _syncAgeTimer() {
    final shouldTick = _visible && widget.lastUpdatedAt != null;
    if (shouldTick && _ageTimer == null) {
      _ageTimer = Timer.periodic(const Duration(seconds: 1), (_) {
        if (mounted) setState(() => _now = DateTime.now());
      });
    } else if (!shouldTick) {
      _ageTimer?.cancel();
      _ageTimer = null;
    }
  }

  @override
  void dispose() {
    _ageTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_visible) return const SizedBox.shrink();

    return _statusCard(
      widget,
      _now,
      MediaQuery.textScalerOf(context).scale(14) > 21,
    );
  }
}
