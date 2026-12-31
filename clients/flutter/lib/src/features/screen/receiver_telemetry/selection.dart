import 'dart:async';

import '../../voice/screen_viewer_presence/identity.dart';
import '../sender_metadata/model.dart';
import 'feed.dart';
import 'sample.dart';

class SelectedSenderMeasurements {
  SelectedSenderMeasurements(this.changed);
  final void Function() changed;
  ScreenTelemetryFeed? _feed;
  SenderScope? _scope;
  String? _publication;
  Timer? _expiry;
  SenderSample? _sample;
  final _elapsed = Stopwatch();
  String? _profile;
  bool expired = false;

  SenderSample? get sample => _sample;
  int? get ageMs =>
      _sample == null ? null : _sample!.age + _elapsed.elapsedMilliseconds;

  void bind(
    ScreenTelemetryFeed? feed,
    String? identity,
    String? publication,
    ScreenShareSenderDescriptor? descriptor,
  ) {
    final owner = voiceLeaseIdFromLiveKitIdentity(identity);
    final scope =
        owner == null ||
            publication == null ||
            publication.isEmpty ||
            descriptor == null ||
            descriptor.publisherState != 'sharing'
        ? null
        : (owner, descriptor.mediaSessionId, descriptor.publicationGeneration);
    if (_feed == feed &&
        _scope == scope &&
        _publication == publication &&
        _profile == descriptor?.requestedProfileId) {
      return;
    }
    dispose();
    if (scope == null || feed == null) return;
    _scope = scope;
    _profile = descriptor?.requestedProfileId;
    _publication = publication;
    _feed = feed;
    feed.listen(scope, _receive);
  }

  void _receive(SenderSample? sample) {
    if (sample != null && sample.scope != _scope) return;
    if (sample == null && _sample == null) return;
    _expiry?.cancel();
    _sample = sample;
    expired = false;
    _elapsed
      ..stop()
      ..reset();
    if (sample != null) {
      final deadline = sample.windowMs == null ? 15001 : 10001;
      if (sample.age >= deadline) {
        expired = true;
        _sample = null;
      } else {
        _elapsed.start();
        _expiry = Timer(Duration(milliseconds: deadline - sample.age), () {
          _sample = null;
          expired = true;
          _elapsed.stop();
          changed();
        });
      }
    }
    changed();
  }

  Map<String, String> get rows {
    final sample = _sample;
    final reason = const {
      'cpu': 'Процессор',
      'bandwidth': 'Пропускная способность',
      'encoder': 'Кодировщик',
      'none': 'Нет',
    }[sample?.reason];
    final values = <String, String>{
      if (sample?.encode == null &&
          sample?.capture == null &&
          sample?.sent == null)
        'Измерено у отправителя': 'Нет данных',
      if (sample?.bitrate case final bps?)
        'Битрейт отправителя': '${(bps / 1000).toStringAsFixed(1)} кбит/с',
      'Ограничение у отправителя': ?reason,
    };
    return values;
  }

  void dispose() {
    _feed?.remove(_receive);
    _expiry?.cancel();
    _elapsed.stop();
    expired = false;
    _sample = null;
    _profile = null;
    _scope = null;
    _publication = null;
    _feed = null;
  }
}
