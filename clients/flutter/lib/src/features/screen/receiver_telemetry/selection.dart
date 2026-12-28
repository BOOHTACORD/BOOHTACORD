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
    if (_feed == feed && _scope == scope && _publication == publication) return;
    dispose();
    if (scope == null || feed == null) return;
    _scope = scope;
    _publication = publication;
    _feed = feed;
    feed.listen(scope, _receive);
  }

  void _receive(SenderSample? sample) {
    if (sample != null && sample.scope != _scope) return;
    if (sample == null && _sample == null) return;
    _expiry?.cancel();
    _sample = sample;
    if (sample != null) {
      _expiry = Timer(
        Duration(milliseconds: 15001 - sample.age),
        () => _receive(null),
      );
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
      if (sample?.capture case final fps?)
        'Захват у отправителя': '${fps.toStringAsFixed(1)} FPS',
      if (sample?.encode case final fps?)
        'Кодирование у отправителя': '${fps.toStringAsFixed(1)} FPS',
      if (sample?.bitrate case final bps?)
        'Битрейт отправителя': '${(bps / 1000).toStringAsFixed(1)} кбит/с',
      'Ограничение у отправителя': ?reason,
    };
    return values.isEmpty ? {'Измерено у отправителя': 'Нет данных'} : values;
  }

  void dispose() {
    _feed?.remove(_receive);
    _expiry?.cancel();
    _sample = null;
    _scope = null;
    _publication = null;
    _feed = null;
  }
}
