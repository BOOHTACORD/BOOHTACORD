import '../../../show_screen_share_setup/component.dart';
import '../../../voice_dock_button/component.dart';
import '../../../voice_dock_ptt_button/component.dart';
import '../../../native_bindings.dart';
import '../../lifecycle/context.dart';
import '../../../../voice_overlay_settings/factory.dart';

extension VoiceDockConnectedControlsRenderer on WorkspaceVoiceDockContext {
  Widget renderVoiceDockConnectedControls(BuildContext context) {
    final desktop =
        !compact &&
        switch (Theme.of(context).platform) {
          TargetPlatform.windows ||
          TargetPlatform.macOS ||
          TargetPlatform.linux => true,
          _ => false,
        };
    final retryStop = state.screen.backgroundStopPending;
    final stopAction =
        retryStop || state.screenSharePhase == ScreenSharePhase.sharing;
    final controls = <Widget>[
      if (compact &&
          state.usesTouchPushToTalk &&
          state.audioActivationMode == AudioActivationMode.ptt)
        WorkspaceVoiceDockPttButton(state: state)
      else
        WorkspaceVoiceDockButton(
          compact: compact,
          tooltip: !state.microphoneAllowed
              ? 'Микрофон выключен в AFK-канале'
              : state.microphoneUnavailable
              ? 'Микрофон недоступен · повторить включение'
              : state.audioActivationMode == AudioActivationMode.ptt
              ? 'Микрофон управляется push-to-talk'
              : state.microphoneMuted
              ? 'Включить микрофон'
              : 'Выключить микрофон',
          semanticsLabel: !state.microphoneAllowed
              ? 'Микрофон выключен в AFK-канале'
              : state.microphoneUnavailable
              ? 'Повторить включение микрофона — микрофон недоступен'
              : state.audioActivationMode == AudioActivationMode.ptt
              ? 'Микрофон управляется push-to-talk'
              : state.microphoneMuted
              ? 'Включить микрофон'
              : 'Выключить микрофон',
          icon: state.microphoneMuted ? Icons.mic_off : Icons.mic,
          danger: state.microphoneMuted,
          dangerActive:
              state.microphoneMuted &&
              !state.microphoneUnavailable &&
              state.audioActivationMode != AudioActivationMode.ptt,
          toggled: !state.microphoneMuted,
          enabled:
              (!desktop || workspaceConnected) &&
              state.microphoneAllowed &&
              state.audioActivationMode != AudioActivationMode.ptt &&
              !state.deafened,
          onTap: state.toggleMicrophone,
        ),
      WorkspaceVoiceDockButton(
        compact: compact,
        tooltip: state.deafenChanging
            ? 'Меняем состояние звука…'
            : state.deafened
            ? 'Включить удалённый звук'
            : 'Выключить удалённый звук',
        icon: state.deafened ? Icons.headset_off : Icons.headphones,
        danger: state.deafened,
        dangerActive: state.deafened,
        toggled: state.deafened,
        enabled:
            !state.deafenChanging &&
            (desktop
                ? workspaceConnected
                : state.voicePhase != VoicePhase.leaving),
        onTap: state.toggleDeafen,
      ),
      WorkspaceVoiceDockButton(
        compact: compact,
        setupLauncher: !stopAction,
        tooltip: switch (state.screenSharePhase) {
          ScreenSharePhase.starting => 'Запускаем демонстрацию экрана…',
          ScreenSharePhase.stopping => 'Останавливаем демонстрацию…',
          ScreenSharePhase.sharing => 'Остановить демонстрацию экрана',
          _ when retryStop => 'Повторить остановку демонстрации',
          _ => 'Начать демонстрацию экрана',
        },
        icon: stopAction
            ? Icons.stop_screen_share_outlined
            : Icons.screen_share_outlined,
        danger: stopAction,
        enabled: switch (state.screenSharePhase) {
          ScreenSharePhase.starting || ScreenSharePhase.stopping => false,
          ScreenSharePhase.sharing => state.voicePhase != VoicePhase.leaving,
          _ =>
            state.voicePhase == VoicePhase.connected ||
                state.voicePhase == VoicePhase.listener,
        },
        onTap: stopAction
            ? state.stopScreenShare
            : () => unawaited(workspaceShowScreenShareSetup(context, state)),
      ),
      WorkspaceVoiceDockButton(
        compact: compact,
        tooltip: state.voicePhase == VoicePhase.leaving
            ? 'Выходим…'
            : desktop && state.voicePhase == VoicePhase.reconnecting
            ? 'Отменить переподключение'
            : 'Выйти из голосового канала',
        icon: Icons.call_end,
        danger: true,
        enabled: state.voicePhase != VoicePhase.leaving,
        onTap: state.leaveVoiceByUser,
      ),
    ];
    final buttons = <Widget>[
      ...controls.take(3),
      SizedBox.square(
        dimension: compact ? 48 : 40,
        child: PopupMenuButton<String>(
          tooltip: 'Ещё настройки голоса',
          enabled: state.voicePhase != VoicePhase.leaving,
          onSelected: (action) {
            switch (action) {
              case 'sounds':
                unawaited(
                  state.setVoiceStreamSoundEnabled(
                    !state.voiceStreamSoundEnabled,
                  ),
                );
              case 'room-event-sounds':
                unawaited(
                  state.setVoiceRoomEventSoundsEnabled(
                    !state.voiceRoomEventSoundsEnabled,
                  ),
                );
              case 'overlay':
                state.setVoiceOverlayEnabled(!state.voiceOverlay.enabled);
              case 'speakers':
                state.setVoiceOverlayOnlySpeakers(
                  !state.voiceOverlay.onlySpeakers,
                );
              case 'settings':
                unawaited(showVoiceOverlaySettings(context, state));
              case 'edit':
                unawaited(toggleVoiceOverlayEditing(state));
            }
          },
          itemBuilder: (_) => [
            CheckedPopupMenuItem(
              value: 'sounds',
              checked: state.voiceStreamSoundEnabled,
              child: const Text('Сигнал новых трансляций'),
            ),
            CheckedPopupMenuItem(
              value: 'room-event-sounds',
              checked: state.voiceRoomEventSoundsEnabled,
              child: const Text('Звуки входа и выхода'),
            ),
            if (!kIsWeb && defaultTargetPlatform == TargetPlatform.windows) ...[
              CheckedPopupMenuItem(
                value: 'overlay',
                checked: state.voiceOverlay.enabled,
                enabled: workspaceConnected,
                child: const Text('Панель говорящих'),
              ),
              CheckedPopupMenuItem(
                value: 'speakers',
                checked: state.voiceOverlay.onlySpeakers,
                enabled: workspaceConnected,
                child: const Text('Только говорящие'),
              ),
              PopupMenuItem(
                value: 'settings',
                enabled: workspaceConnected,
                child: const Text('Настройки панели'),
              ),
              PopupMenuItem(
                value: 'edit',
                enabled: workspaceConnected && state.voiceOverlay.enabled,
                child: Text(
                  state.voiceOverlayWindowsClient?.configuration.editing == true
                      ? 'Завершить перемещение'
                      : 'Переместить панель',
                ),
              ),
            ],
          ],
          icon: const Icon(Icons.more_horiz),
        ),
      ),
      if (desktop)
        Padding(padding: const EdgeInsets.only(left: 8), child: controls.last)
      else
        controls.last,
    ];
    return LayoutBuilder(
      builder: (_, constraints) {
        final minimumWidth =
            4 * (compact ? 48.0 : 42.0) + (compact ? 48.0 : 40.0);
        if (desktop) {
          return Center(
            child: Wrap(
              alignment: WrapAlignment.center,
              spacing: constraints.maxWidth >= minimumWidth + 24 ? 4 : 0,
              runSpacing: 4,
              children: buttons,
            ),
          );
        }
        if (constraints.maxWidth < minimumWidth) {
          return Wrap(spacing: 4, runSpacing: 4, children: buttons);
        }
        return Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: buttons,
        );
      },
    );
  }
}
