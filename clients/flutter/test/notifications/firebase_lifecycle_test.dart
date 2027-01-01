import 'dart:async';

import 'package:boohtacord_desktop/src/features/notifications/mobile_driver/config.dart';
import 'package:boohtacord_desktop/src/features/notifications/mobile_driver/firebase_driver.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_test/flutter_test.dart';

import 'mobile_fakes.dart';

class _Driver extends FirebasePushDriver {
  _Driver(_Source source) : super(testConfig, source: source);
  @override
  bool get supported => true;
}

class _Source extends FirebasePushSource {
  final prepared = Completer<void>();
  final configured = Completer<void>();
  final active = [0, 0, 0];
  final created = [0, 0, 0];
  var starts = 0;
  bool failSecond = false;
  final events = StreamController<RemoteMessage>.broadcast();
  @override
  Future<void> prepare() {
    starts++;
    return prepared.future;
  }

  @override
  Future<void> configure(PushBuildConfig configuration) => configured.future;
  @override
  void installBackgroundHandler() {}
  Stream<T> count<T>(int index, Stream<T> stream) => Stream<T>.multi((sink) {
    active[index]++;
    created[index]++;
    final subscription = stream.listen(sink.add);
    sink.onCancel = () async {
      active[index]--;
      await subscription.cancel();
    };
  });
  @override
  Stream<RemoteMessage> get messages => count(0, events.stream);
  @override
  Stream<RemoteMessage> get taps {
    if (failSecond) throw StateError('listen failed');
    return count(1, events.stream);
  }

  @override
  Stream<String> get targets => count(2, events.stream.map((_) => 'target'));
}

void main() {
  for (final early in [true, false]) {
    test(
      'dispose before Firebase listener installation, early=$early',
      () async {
        final source = _Source();
        final driver = _Driver(source);
        var forwarded = 0;
        driver.messages.listen((_) => forwarded++);
        final pending = driver.initializeForPush().catchError((Object _) {});
        if (!early) source.prepared.complete();
        await Future<void>.delayed(Duration.zero);
        await driver.dispose();
        if (early) source.prepared.complete();
        source.configured.complete();
        await pending;
        source.events.add(const RemoteMessage());
        await source.events.close();
        expect(source.active, [0, 0, 0]);
        expect(source.created, [0, 0, 0]);
        expect(forwarded, 0);
      },
    );
  }
  test(
    'partial subscription failure releases earlier listeners and permits retry',
    () async {
      final source = _Source()..failSecond = true;
      source.prepared.complete();
      source.configured.complete();
      final driver = _Driver(source);
      await expectLater(driver.initializeForPush(), throwsStateError);
      expect(source.active, [0, 0, 0]);
      source.failSecond = false;
      await driver.initializeForPush();
      expect(source.active, [1, 1, 1]);
      await driver.dispose();
      await driver.dispose();
      expect(source.active, [0, 0, 0]);
      await source.events.close();
    },
  );
  test(
    'concurrent initialization owns one listener per source per driver',
    () async {
      final source = _Source();
      source.prepared.complete();
      source.configured.complete();
      for (var i = 0; i < 3; i++) {
        final driver = _Driver(source);
        await Future.wait([
          driver.initializeForPush(),
          driver.initializeForPush(),
        ]);
        expect(source.active, [1, 1, 1]);
        await driver.dispose();
        expect(source.active, [0, 0, 0]);
      }
      expect(source.starts, 3);
      await source.events.close();
    },
  );
}
