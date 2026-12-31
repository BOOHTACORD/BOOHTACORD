import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;

import '../../../services/screen_share_metrics.dart';
import 'counter_window.dart';

typedef _SourceFrameSample = ({
  String layer,
  String source,
  double timestampMs,
  double frames,
  int? width,
  int? height,
});

/// Measures the source feeding the selected screen RTP encoding. RTC source
/// counters are optional and must never be replaced with a configured FPS.
class ScreenCapturedFpsSampler {
  _SourceFrameSample? _previous;

  int? get width => _previous?.width;
  int? get height => _previous?.height;

  void clear() => _previous = null;

  double? sample(
    List<rtc.StatsReport> reports,
    String? outboundId,
    String? layerIdentity,
    double? reportWindowMs,
  ) {
    final current = _findSource(reports, outboundId, layerIdentity);
    if (current == null) {
      clear();
      return null;
    }
    final previous = _previous;
    if (previous != null &&
        previous.layer == current.layer &&
        previous.source == current.source &&
        current.timestampMs == previous.timestampMs) {
      return null;
    }
    _previous = current;
    if (previous == null ||
        previous.layer != current.layer ||
        previous.source != current.source ||
        reportWindowMs == null ||
        !reportWindowMs.isFinite ||
        reportWindowMs <= 0 ||
        reportWindowMs > 10000) {
      return null;
    }
    final elapsed = current.timestampMs - previous.timestampMs;
    // The source and outbound report are collected by the same getStats call.
    // Small host/RTC timestamp jitter is expected; a different interval is not.
    final tolerance = reportWindowMs * 0.1 + 20;
    if (elapsed <= 0 ||
        elapsed > 10000 ||
        (elapsed - reportWindowMs).abs() > tolerance) {
      return null;
    }
    return screenMetricRate(
      previous.frames,
      current.frames,
      elapsed,
      1000,
      240,
    );
  }
}

_SourceFrameSample? _findSource(
  List<rtc.StatsReport> reports,
  String? outboundId,
  String? layerIdentity,
) {
  if (outboundId == null || layerIdentity == null) return null;
  final outgoing = reports
      .where((row) => row.type == 'outbound-rtp' && row.id == outboundId)
      .take(2)
      .toList();
  if (outgoing.length != 1) return null;
  final sourceId = outgoing.single.values['mediaSourceId'];
  if (sourceId is! String || sourceId.isEmpty) return null;
  final matches = reports
      .where((row) => row.type == 'media-source' && row.id == sourceId)
      .take(2)
      .toList();
  if (matches.length != 1) return null;
  final row = matches.single;
  if ((row.values['kind'] ?? row.values['mediaType']) != 'video') return null;
  final frames = row.values['frames'];
  if (frames is! num ||
      !screenCounterValid(frames) ||
      frames != frames.roundToDouble() ||
      !row.timestamp.isFinite ||
      row.timestamp < 0) {
    return null;
  }
  return (
    layer: layerIdentity,
    source: sourceId,
    timestampMs: webRtcStatsTimestampMs(row.timestamp),
    frames: frames.toDouble(),
    width: _dimension(row.values['width']),
    height: _dimension(row.values['height']),
  );
}

int? _dimension(Object? value) =>
    value is num && value.isFinite && value == value.roundToDouble()
    ? screenCounterPixelDimension(value)
    : null;
