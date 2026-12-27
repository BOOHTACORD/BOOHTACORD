import 'device_selection/handler.dart';
import 'voice_shortcuts/handler.dart';
import 'microphone_processing/handler.dart';
import 'microphone_activation/handler.dart';
import '../../audio_device_shown_by_dropdown/component.dart';
import '../../audio_settings_card/component.dart';
import '../../header/component.dart';
import '../../native_bindings.dart';
import '../../../../widgets/windows_audio_guidance.dart';

import '../lifecycle/context.dart';
import '../handler_bindings.dart';

mixin WorkspaceAudioSettingsScreenBuildBinding
    on WorkspaceAudioSettingsScreenContext {
  @override
  Widget build(BuildContext context) {
    return executeWorkspaceAudioSettingsScreenBuild(context);
  }
}

extension WorkspaceAudioSettingsScreenBuildAction
    on WorkspaceAudioSettingsScreenContext {
  Widget executeWorkspaceAudioSettingsScreenBuild(BuildContext context) {
    final compact =
        MediaQuery.sizeOf(context).width < GcLayout.mobileBreakpoint;
    return PopScope<Object?>(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) onBack();
      },
      child: AnimatedBuilder(
        animation: state,
        builder: (context, _) {
          final inputDevice = workspaceAudioDeviceShownByDropdown(
            state.audioInputDevices,
            state.selectedAudioInputId,
          );
          final outputDevice = workspaceAudioDeviceShownByDropdown(
            state.audioOutputDevices,
            state.selectedAudioOutputId,
          );
          return Column(
            children: [
              WorkspaceHeader(
                icon: Icons.tune,
                title: 'Настройки аудио',
                subtitle: '',
                onBack: compact ? onBack : null,
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      autofocus: true,
                      tooltip: 'Обновить список устройств',
                      onPressed: state.audioDevicesLoading
                          ? null
                          : state.refreshAudioDevices,
                      icon: state.audioDevicesLoading
                          ? const SizedBox.square(
                              dimension: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.refresh),
                    ),
                    if (!compact)
                      IconButton(
                        tooltip: 'Закрыть настройки аудио',
                        onPressed: onBack,
                        icon: const Icon(Icons.close),
                      ),
                  ],
                ),
              ),
              Expanded(
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final horizontalInset = compact ? 16.0 : 24.0;
                    final contentWidth =
                        (constraints.maxWidth - horizontalInset * 2).clamp(
                          0.0,
                          double.infinity,
                        );
                    const columnSpacing = 20.0;
                    const minCardWidthForColumns = 420.0;
                    final useTwoColumns =
                        contentWidth >=
                        minCardWidthForColumns * 2 + columnSpacing;
                    final cards = <Widget>[
                      renderAudioSettingsScreenDeviceSelection(
                        compact,
                        inputDevice,
                        outputDevice,
                      ),
                      renderAudioSettingsScreenMicrophoneActivation(compact),
                      if (!state.usesTouchPushToTalk ||
                          hardwareKeyboardAvailable)
                        renderAudioSettingsScreenVoiceShortcuts(compact),
                      renderAudioSettingsScreenMicrophoneProcessing(compact),
                    ];
                    final content = useTwoColumns
                        ? Wrap(
                            spacing: columnSpacing,
                            children: [
                              for (final card in cards)
                                SizedBox(
                                  width: (contentWidth - columnSpacing) / 2,
                                  child: card,
                                ),
                            ],
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: cards,
                          );
                    return ListView(
                      key: const ValueKey('audio-settings-list'),
                      padding: EdgeInsets.fromLTRB(
                        horizontalInset,
                        compact ? 24 : 32,
                        horizontalInset,
                        compact ? 48 : 32,
                      ),
                      children: [
                        content,
                        WorkspaceAudioSettingsCard(
                          cardKey: const ValueKey(
                            'audio-settings-playback-card',
                          ),
                          title: 'Воспроизведение',
                          subtitle: 'Громкость участников и демонстраций на этом устройстве.',
                          compact: compact,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              AudioVolumeReset(
                                reset: state.resetAudioVolumes,
                                warning: state.voiceVolumeWarning,
                              ),
                              if (defaultTargetPlatform ==
                                  TargetPlatform.windows) ...[
                                const SizedBox(height: 16),
                                const WindowsAudioGuidance(),
                              ],
                            ],
                          ),
                        ),
                        WorkspaceAudioSettingsCard(
                          cardKey: const ValueKey(
                            'audio-settings-diagnostics-card',
                          ),
                          title: 'Диагностика',
                          subtitle: 'Технические сведения доступны по запросу.',
                          compact: compact,
                          child: AudioProcessingAdvancedSettings(
                            voiceConnected:
                                state.voicePhase != VoicePhase.idle &&
                                state.voicePhase != VoicePhase.error,
                            voiceDiagnostics: state.voiceAudioDiagnostics,
                          ),
                        ),
                      ],
                    );
                  },
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
