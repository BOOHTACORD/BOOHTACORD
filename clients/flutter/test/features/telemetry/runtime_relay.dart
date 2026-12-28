import 'package:boohtacord_desktop/src/core/session/session_store.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

// The Go QA relay supplies a synthetic principal. Never use a real session.
Future<void> bindTestRelay(SessionStore session, Uri relay) async {
  expect(relay.scheme, 'http');
  expect(relay.host, '127.0.0.1');
  expect(relay.userInfo, isEmpty);
  FlutterSecureStorage.setMockInitialValues({});
  session.baseUrl = '${relay.origin}/api/v1';
  await session.writeCookie('session=synthetic-native-qa');
}
