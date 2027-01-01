import 'dart:async';

import 'package:boohtacord_desktop/src/features/notifications/remote_payload/envelope.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:boohtacord_desktop/src/core/http/transport.dart';
import 'package:boohtacord_desktop/src/features/notifications/server_preferences/api.dart';

NotificationEnvelope tapAt(DateTime now) => NotificationEnvelope.parse({
  'version': 1,
  'generation': 1,
  'binding_ref': 'a' * 16,
  'notification_ref': 'b' * 16,
  'group_ref': 'c' * 16,
  'template': 'mention',
  'expires_at': now.add(const Duration(hours: 1)).toIso8601String(),
}, now)!;

class TapApi extends NotificationApi {
  TapApi() : super(ApiTransport(), 'actor');
  int requests = 0;
  Object? failure;
  late final result = Completer<Map<String, dynamic>>();

  @override
  Future<Map<String, dynamic>> checked(
    String method,
    String path, [
    Map<String, dynamic>? body,
  ]) async {
    expect(path, '/notification-references/resolve');
    requests++;
    if (failure != null) throw failure!;
    return result.future;
  }
}
