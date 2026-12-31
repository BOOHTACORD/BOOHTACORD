import '../../../telemetry/report_media/sender_sample.dart';
import 'livekit_layers.dart';
import 'models.dart';

ScreenSenderLayerMetrics? measuredSenderLayer(
  List<ScreenSenderLayerMetrics> layers,
) {
  // A single stream with a valid interval can stall. Never mix simulcast layers.
  if (layers.length == 1 &&
      layers.single.state == 'INACTIVE' &&
      layers.single.windowMs != null &&
      (layers.single.encodedFramesPerSecond != null ||
          layers.single.sentFramesPerSecond != null)) {
    return layers.single;
  }
  final active = layers.where((layer) => layer.state == 'ACTIVE').toList()
    ..sort(
      (a, b) =>
          (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0),
    );
  return active.isEmpty ? null : active.first;
}

Map<String, Object> senderMeasurementFields(
  List<ScreenSenderLayerMetrics> layers, {
  double? capturedFps,
}) {
  final selected = measuredSenderLayer(layers);
  if (selected?.windowMs == null) {
    return {
      'stats_source': 'unsupported',
      'collection_state': layers.any((layer) => layer.state == 'STALE')
          ? 'stale'
          : layers.isEmpty
          ? 'unavailable'
          : layers.any((layer) => layer.state == 'UNKNOWN')
          ? 'unknown'
          : 'inactive',
    };
  }
  final result = <String, Object>{
    'stats_source': 'webrtc_interval',
    'stats_window_ms': selected!.windowMs!,
    'collection_state': selected.state == 'ACTIVE' ? 'active' : 'inactive',
  };
  void add(String key, double? value, double max) {
    if (value != null && value.isFinite && value >= 0 && value <= max) {
      result[key] = value;
    }
  }

  add('captured_fps', capturedFps, 240);
  add('sent_fps', selected.sentFramesPerSecond, 240);
  add(
    'selected_layer_bitrate_kbps',
    selected.bitrateBps == null ? null : selected.bitrateBps! / 1000,
    100000,
  );
  add(
    'retransmitted_bitrate_kbps',
    selected.retransmittedBps == null
        ? null
        : selected.retransmittedBps! / 1000,
    100000,
  );
  add('encode_ms_per_frame', selected.encodeMsPerFrame, 60000);
  add('nack_per_second', selected.nackPerSecond, 1000000);
  add('pli_per_second', selected.pliPerSecond, 1000000);
  add('fir_per_second', selected.firPerSecond, 1000000);
  if (layers.isNotEmpty &&
      layers.every(
        (layer) =>
            layer.bitrateBps != null &&
            layer.windowMs == selected.windowMs &&
            layer.timestampMs == selected.timestampMs,
      )) {
    add(
      'total_bitrate_kbps',
      layers.fold<double>(0, (sum, layer) => sum + layer.bitrateBps!) / 1000,
      100000,
    );
  }
  return result;
}

ScreenShareSenderSnapshot? senderSnapshot(ScreenSenderLayerSource? selected) =>
    selected == null
    ? null
    : screenShareSenderSnapshotFromStats([
        ScreenShareSenderStats(
          timestampMs: selected.counters.timestampMs,
          frameWidth: selected.counters.width,
          frameHeight: selected.counters.height,
          bytesSent: selected.counters.bytesSent,
          framesSent: selected.counters.encodedFrames,
          roundTripTimeSeconds: selected.roundTripTimeSeconds,
        ),
      ]);

List<SenderMediaSample> senderMediaSamples(
  List<ScreenSenderLayerSource> sources,
  String? selectedId,
) => sources
    .where((item) => item.counters.id == selectedId)
    .map(
      (item) => SenderMediaSample(
        streamId: item.counters.id,
        timestamp: item.counters.timestampMs,
        frameWidth: item.width,
        frameHeight: item.height,
        packetsSent: item.counters.packetsSent,
        packetsLost: item.counters.packetsLost,
        qualityLimitationReason: item.counters.qualityLimitationReason,
      ),
    )
    .toList(growable: false);
