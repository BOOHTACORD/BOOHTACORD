import 'package:boohtacord_desktop/src/app.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../../integration_test/desktop_updates/workspace_mount.dart';

void main() {
  // testWidgets attaches a root synchronously, unlike runApp in a release
  // process. Exercise the initial poll before the test harness mounts it.
  setUpAll(() {
    expect(WidgetsBinding.instance.rootElement, isNull);
    expect(workspaceMounted, isFalse);
  });

  testWidgets('Windows GUI waits for the application after startup', (
    tester,
  ) async {
    await tester.pumpWidget(const SizedBox.shrink());
    expect(workspaceMounted, isFalse);

    final state = AppState(ApiClient());
    addTearDown(state.dispose);
    await tester.pumpWidget(BoohtacordApp(state: state));
    expect(workspaceMounted, isTrue);
    expect(state.phase, AppPhase.loading);
    await tester.pumpWidget(const SizedBox.shrink());
    expect(workspaceMounted, isFalse);
  });
}
