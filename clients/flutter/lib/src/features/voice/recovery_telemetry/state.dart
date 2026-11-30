import 'submit.dart';

final _recoveryClock = Stopwatch()..start();

class VoiceRecoveryTelemetry {
  VoiceRecoveryTelemetry({
    void Function(Map<String, Object>)? report,
    int Function()? clock,
  }) : _report = report ?? reportRecovery,
       _clock = clock ?? (() => _defaultNow());
  final void Function(Map<String, Object>) _report;
  final int Function() _clock;
  int? _started;
  int _attempts = 0;
  static int _defaultNow() => _recoveryClock.elapsedMilliseconds;

  void start() {
    _started = _clock();
    _attempts = 0;
    _emit('start', 'none');
  }

  void attempt() {
    if (_started != null) _attempts = (_attempts + 1).clamp(0, 10000);
  }

  void retry(String reason, {int delayMs = 0}) =>
      _emit('retry', reason, delayMs: delayMs);
  void finish(String event, String reason) {
    if (_started == null) return;
    _emit(event, reason);
    _started = null;
  }

  void _emit(String event, String reason, {int delayMs = 0}) {
    if (_started == null) return;
    final duration = (_clock() - _started!).clamp(0, 604800000);
    try {
      _report({
        'event': event,
        'reason': reason,
        'attempt': _attempts,
        'duration_ms': duration,
        'delay_ms': delayMs.clamp(0, 36000),
      });
    } catch (_) {
      /* Diagnostics never alter media. */
    }
  }
}
