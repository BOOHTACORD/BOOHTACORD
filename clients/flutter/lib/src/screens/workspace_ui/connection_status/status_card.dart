part of 'component.dart';

Widget _statusCard(
  WorkspaceConnectionStatus widget,
  DateTime now,
  bool largeText,
) {
  final chatTone = widget.chatConnected
      ? _StatusTone.connected
      : _StatusTone.reconnecting;
  final voiceTone = switch (widget.voicePhase) {
    VoicePhase.connected || VoicePhase.listener => _StatusTone.voice,
    VoicePhase.joining || VoicePhase.reconnecting => _StatusTone.reconnecting,
    VoicePhase.error => _StatusTone.unavailable,
    _ => _StatusTone.inactive,
  };
  final dockAnnouncesVoice =
      widget.voiceInDock && voiceTone == _StatusTone.reconnecting;
  final rosterTone = switch (widget.rosterPhase) {
    VoiceRosterPhase.fresh => _StatusTone.connected,
    VoiceRosterPhase.stale when widget.rosterRetained =>
      _StatusTone.reconnecting,
    VoiceRosterPhase.initialLoading => _StatusTone.reconnecting,
    VoiceRosterPhase.sessionExpired => _StatusTone.unavailable,
    _ => _StatusTone.unavailable,
  };

  final rosterLabel = switch (widget.rosterPhase) {
    VoiceRosterPhase.fresh => 'Состав обновлён',
    VoiceRosterPhase.stale when widget.rosterRetained => 'Состав устарел',
    VoiceRosterPhase.initialLoading => 'Загружаем состав',
    VoiceRosterPhase.sessionExpired => 'Сессия завершена',
    _ => 'Состав недоступен',
  };
  final lastUpdatedAt = widget.lastUpdatedAt;
  final age = lastUpdatedAt == null
      ? ''
      : ' · ${now.difference(lastUpdatedAt).inSeconds.clamp(0, 1 << 31)} с. назад';

  return Container(
    key: const ValueKey('connection-status-card'),
    width: double.infinity,
    margin: const EdgeInsets.symmetric(vertical: 8),
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: GcColors.surface,
      border: Border.all(color: GcColors.borderSubtle),
      borderRadius: BorderRadius.circular(GcRadii.lg),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _ConnectionStatusItem(
          key: const ValueKey('connection-status-chat'),
          label: widget.chatConnected ? 'Чат подключён' : 'Чат обновляется',
          tone: chatTone,
          liveRegion: true,
        ),
        const SizedBox(height: 8),
        if (!widget.chatConnected) ...[
          Padding(
            padding: EdgeInsets.only(left: largeText ? 0 : 16),
            child: _ConnectionStatusAction(
              largeText: largeText,
              label: 'Повторить связь чата',
              icon: Icons.refresh_rounded,
              onPressed: widget.chatConnecting ? null : widget.onRetryChat,
            ),
          ),
          const SizedBox(height: 8),
        ],
        _ConnectionStatusItem(
          key: const ValueKey('connection-status-voice'),
          label: switch (widget.voicePhase) {
            VoicePhase.connected || VoicePhase.listener => 'Голос подключён',
            VoicePhase.joining =>
              largeText || dockAnnouncesVoice
                  ? 'Входим в голосовой канал'
                  : 'Подключаемся к голосовому каналу',
            VoicePhase.reconnecting =>
              largeText || dockAnnouncesVoice
                  ? 'Возвращаем голосовую связь'
                  : 'Восстанавливаем голосовое соединение',
            _ => 'Голос не подключён',
          },
          tone: voiceTone,
          liveRegion: !dockAnnouncesVoice,
        ),
        const SizedBox(height: 8),
        _ConnectionStatusItem(
          key: const ValueKey('connection-status-roster'),
          label: '$rosterLabel$age',
          tone: rosterTone,
          liveRegion: false,
        ),
        if (widget.rosterPhase == VoiceRosterPhase.stale ||
            widget.rosterPhase == VoiceRosterPhase.unavailable) ...[
          const SizedBox(height: 6),
          Padding(
            padding: EdgeInsets.only(left: largeText ? 0 : 16),
            child: _ConnectionStatusAction(
              largeText: largeText,
              label: 'Обновить состав',
              icon: Icons.refresh_rounded,
              onPressed: widget.rosterCanRetry ? widget.onRetryRoster : null,
            ),
          ),
        ],
      ],
    ),
  );
}
