import 'dart:async';
import 'dart:collection';

import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

const first = 'https://a.invalid/api/v1';
const second = 'https://b.invalid/api/v1';
const legacy = 'boohtacord_session_cookie';
const keyA = '$legacy:https://a.invalid:443';
const keyB = '$legacy:https://b.invalid:443';
const serverKey = 'flutter.server_url';

enum Fault {
  none,
  refused,
  write,
  afterWrite,
  reload,
  read,
  deleteA,
  deleteB,
  legacy,
}

class OfflineApi extends ApiClient {
  OfflineApi()
    : super(client: MockClient((_) async => http.Response('{}', 503)));
  @override
  bool get realtimeEnabled => false;
}

class AddressStorage {
  Fault fault = Fault.none;
  bool failRead = false;
  int stores = 0;
  Completer<void>? barrier;
  final api = OfflineApi();
  late final secure = _Secrets(this);
  final disk = <String, Object>{serverKey: first};

  Future<void> start(Fault mode) async {
    const channel = MethodChannel('plugins.flutter.io/shared_preferences');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(channel, handle);
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    SharedPreferences.resetStatic();
    FlutterSecureStorage.setMockInitialValues(secure);
    await api.initialize();
    secure[legacy] = 'synthetic';
    fault = mode;
  }

  Future<Object> handle(MethodCall call) async {
    if (call.method == 'getAll') {
      if (failRead) {
        failRead = false;
        throw PlatformException(code: 'read');
      }
      return disk;
    }
    if (call.method == 'setString' && call.arguments['key'] == serverKey) {
      stores++;
      await barrier?.future;
      if (fault == Fault.refused) return false;
      if (fault == Fault.reload) failRead = true;
      if (fault == Fault.afterWrite || fault == Fault.none) {
        disk[serverKey] = call.arguments['value'] as String;
      }
      if (fault != Fault.none) throw PlatformException(code: 'write');
    }
    return true;
  }

  Future<String> restart() async {
    fault = Fault.none;
    SharedPreferences.resetStatic();
    final next = OfflineApi();
    await next.initialize();
    return next.baseUrl;
  }
}

class _Secrets extends MapBase<String, String> {
  _Secrets(this.prefs);
  final AddressStorage prefs;
  final data = {keyA: 'synthetic-a', keyB: 'synthetic-b'};
  @override
  Iterable<String> get keys => data.keys;
  @override
  String? operator [](Object? key) => data[key];
  @override
  void operator []=(String key, String value) => data[key] = value;
  @override
  void clear() => data.clear();
  @override
  String? remove(Object? key) {
    const failures = {
      Fault.deleteA: keyA,
      Fault.deleteB: keyB,
      Fault.legacy: legacy,
    };
    if (failures[prefs.fault] == key) {
      throw StateError('synthetic erase refusal');
    }
    if (prefs.fault == Fault.read && key == legacy) {
      SharedPreferences.resetStatic();
      prefs.failRead = true;
    }
    return data.remove(key);
  }
}
