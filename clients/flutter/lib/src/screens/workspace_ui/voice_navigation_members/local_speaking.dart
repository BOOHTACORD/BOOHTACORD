import '../native_bindings.dart';

class WindowsLocalSpeaking extends StatefulWidget {
  const WindowsLocalSpeaking({
    super.key,
    required this.state,
    required this.participant,
    required this.builder,
  });

  final AppState state;
  final LocalParticipant participant;
  final Widget Function(bool speaking) builder;

  @override
  State<WindowsLocalSpeaking> createState() => _WindowsLocalSpeakingState();
}

class _WindowsLocalSpeakingState extends State<WindowsLocalSpeaking> {
  late Listenable _events;
  late bool _speaking;

  bool _read() {
    final state = widget.state;
    if (state.voicePhase != VoicePhase.connected ||
        !state.microphoneAllowed ||
        state.microphoneMuted ||
        state.deafened ||
        state.microphoneUnavailable ||
        !widget.participant.isMicrophoneEnabled()) {
      return false;
    }
    if (widget.participant.isSpeaking) return true;

    // The local gate can open before the SFU reports an active speaker.
    final meter = state.microphoneControlsRuntime;
    if (meter.status != 'active' || !meter.gateOpen) return false;
    final settings = state.microphoneSettings;
    if (!state.audioProcessing.autoGainControl &&
        settings.microphoneGainPercent == 0) {
      return false;
    }
    // Push-to-talk bypasses the native gate, even in silence.
    return state.audioActivationMode == AudioActivationMode.vad ||
        (state.pushToTalkPressed && meter.levelDb >= settings.vadThresholdDb);
  }

  void _refresh() {
    final next = _read();
    if (next != _speaking) setState(() => _speaking = next);
  }

  void _listen() {
    _events = Listenable.merge([
      widget.participant,
      widget.state.microphoneControlsRuntime,
    ])..addListener(_refresh);
  }

  @override
  void initState() {
    super.initState();
    _speaking = _read();
    _listen();
  }

  @override
  void didUpdateWidget(WindowsLocalSpeaking oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.participant != widget.participant ||
        oldWidget.state != widget.state) {
      _events.removeListener(_refresh);
      _listen();
    }
    _speaking = _read();
  }

  @override
  void dispose() {
    _events.removeListener(_refresh);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.builder(_speaking);
}
