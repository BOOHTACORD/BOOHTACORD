import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;

List<rtc.StatsReport> reports(
  int seconds,
  num frames, {
  String source = 'screen-source',
  String outbound = 'screen-out',
  bool linked = true,
  bool duplicate = false,
  String kind = 'video',
}) => [
  rtc.StatsReport(outbound, 'outbound-rtp', seconds * 1000000, {
    'kind': 'video',
    if (linked) 'mediaSourceId': source,
  }),
  rtc.StatsReport(source, 'media-source', seconds * 1000000, {
    'kind': kind,
    'frames': frames,
    'framesPerSecond': 60,
  }),
  if (duplicate)
    rtc.StatsReport(source, 'media-source', seconds * 1000000, {
      'kind': 'video',
      'frames': frames + 1,
    }),
  rtc.StatsReport('other-source', 'media-source', seconds * 1000000, {
    'kind': 'video',
    'frames': seconds * 240,
  }),
];
