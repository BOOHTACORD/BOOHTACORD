import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;
import 'package:livekit_client/livekit_client.dart';

import '../../../services/screen_share_diagnostics.dart';
import '../../../services/screen_share_metrics.dart';
import 'controller.dart';
import 'livekit_layers.dart';
import 'report_measurements.dart';
import 'stats_poller.dart';

import 'dart:async';

import '../runtime_apply/options.dart';

extension ScreenShareSample on ScreenShareMetricsController {
  Future<void> sample(LocalVideoTrack track, int revision) async {
    final ticket = scope.capture();
    bool currentPublication() =>
        ticket.isActive &&
        revision == gate.generation &&
        identical(track, this.track);
    if (!currentPublication() || !isSharing() || !gate.tryEnter(revision)) {
      return;
    }
    try {
      final observe = captureObservation?.call();
      final sender = track.sender;
      statsPoller = sender == null ? null : screenStatsPoller(sender);
      final List<rtc.StatsReport> reports = sender == null
          ? const []
          : await statsPoller!.read(sender.getStats);
      final double? measuredAtMs = sender == null
          ? null
          : sampleClock.elapsedMilliseconds.toDouble();
      if (!currentPublication() || !isSharing()) {
        return;
      }
      final sources = screenSenderSourcesFromReports(reports);
      final layerSample = sampleLiveKitScreenLayers(
        layerSampler,
        sources,
        sampleClock.elapsedMilliseconds.toDouble(),
      );
      layerDiagnostics = layerSample.diagnostics.layers;
      final selected = layerSample.selected;
      final capturedFps = defaultTargetPlatform == TargetPlatform.windows
          ? statsPoller?.capturedFps.sample(
              reports,
              selected?.counters.streamId,
              selected?.counters.id,
              layerSample.diagnostics.selected?.windowMs,
            )
          : null;
      final measurementFields = senderMeasurementFields(
        layerDiagnostics,
        capturedFps: capturedFps,
      );
      final total = measurementFields['total_bitrate_kbps'];
      totalBitrateBps = total is num ? total * 1000 : null;
      if (previousLayerId != layerSample.diagnostics.selected?.id) {
        previous = null;
      }
      previousLayerId = layerSample.diagnostics.selected?.id;
      final current = senderSnapshot(selected);
      if (!currentPublication() || !isSharing()) {
        return;
      }
      final report = buildScreenShareSenderReport(
        previous: previous,
        current: current,
        platform: nativeScreenMetricsPlatform(defaultTargetPlatform)!,
      );
      logScreenShareDiagnostic(
        current == null
            ? ScreenShareDiagnosticEvent.senderStatsUnavailable
            : ScreenShareDiagnosticEvent.senderStatsSampled,
        platform: defaultTargetPlatform,
        senderStatsEntries: reports.length,
        framesSent: current?.framesSent?.round(),
        bytesSent: current?.bytesSent?.round(),
        encodedFramesPerSecond: report.encodedFps?.round(),
      );
      previous = current;
      this.report = report;
      sampledAt = measuredAtMs == null ? null : DateTime.now();
      sampledAtMonotonicMs = measuredAtMs;
      final mediaSamples = senderMediaSamples(
        sources,
        layerSample.diagnostics.selected?.id,
      );
      reportMeasurementFields = Map.unmodifiable({
        ...measurementFields,
        ...telemetry.fields(
          mediaSamples,
          readQuality(),
          readRoom()?.localParticipant?.connectionQuality ??
              ConnectionQuality.unknown,
        ),
      });
      changed();
      unawaited(
        observe?.call(
          ScreenAdaptationObservation(
            report,
            List.unmodifiable(layerDiagnostics),
            sampleClock.elapsedMilliseconds.toDouble(),
          ),
        ),
      );
    } catch (error) {
      if (!currentPublication()) {
        return;
      }
      senderStatsUnavailable(error);
    } finally {
      gate.leave(revision);
    }
  }
}
