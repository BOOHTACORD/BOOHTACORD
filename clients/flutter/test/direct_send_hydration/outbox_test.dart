import 'dart:async';

import 'package:boohtacord_desktop/src/features/conversation/lifecycle/controller.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import 'fixture.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));
  for (final status in [403, 404]) {
    test('outbox stops queued DM on $status', () async {
      final f = SendFixture()..postGate = Completer<http.Response>();
      addTearDown(f.dispose);
      final first = f.state.sendDirect('first');
      final second = f.state.sendDirect('second');
      await f.postRequested.future;
      expect(f.state.conversation.pendingDirectSends, hasLength(2));
      f.postGate!.complete(f.response({'error': 'denied'}, status));
      expect(await Future.wait([first, second]), [false, false]);
      expect(f.posts, 1);
      expect(f.state.conversation.blockedSendRetries, hasLength(2));
    });
  }
  test('outbox cancels queued DM on logout', () async {
    final f = SendFixture()..postGate = Completer<http.Response>();
    addTearDown(f.dispose);
    final first = f.state.sendDirect('first');
    final second = f.state.sendDirect('second');
    await f.postRequested.future;
    expect(f.state.conversation.pendingDirectSends, hasLength(2));
    f.state.session.scope.close();
    f.state.conversation.clear();
    f.postGate!.complete(f.response(f.row(attachments: false), 201));
    expect(await Future.wait([first, second]), [false, false]);
    expect(f.posts, 1);
    expect(f.state.directMessageHistory, isEmpty);
  });
}
