import 'package:boohtacord_desktop/src/features/updates/banner.dart';
import 'package:boohtacord_desktop/src/features/updates/controller.dart';
import 'package:boohtacord_desktop/src/features/updates/model.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/artifact.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/coordinator.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'update_card_fixture.dart';

void main() {
  late UpdateCardFixture fixture;
  setUp(() {
    fixture = UpdateCardFixture();
    fixture.updates
      ..visible = true
      ..status = UpdateCheckStatus.ok
      ..lastSuccessfulCheckAt = DateTime(2026)
      ..result = UpdateResult.updateAvailable
      ..policy = const UpdatePolicy(
        state: UpdatePolicyState.published,
        target: UpdateTarget(
          releaseId: 'win2',
          releaseOrder: 2,
          version: '1.0.2',
          arches: ['x64'],
          installArtifact: SignedInstallArtifact(
            keyId: 'test',
            payload: 'fixture',
            signature: 'fixture',
          ),
        ),
      );
  });
  tearDown(() => fixture.updates.dispose());

  testWidgets(
    'a stale desktop banner offers a fresh check instead of the old download',
    (tester) async {
      final updates = fixture.updates
        ..stale = true
        ..status = UpdateCheckStatus.error;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ClientUpdateBanner(updates: updates, appBusy: false),
          ),
        ),
      );
      expect(find.text('Обновить'), findsNothing);
      expect(find.text('Повторить'), findsOneWidget);
      expect(find.textContaining('данные устарели'), findsOneWidget);
    },
  );

  testWidgets(
    'a failed download has one retry, a conflicting identity has none',
    (tester) async {
      await fixture.desktop.nativeFailed(reason: 'network');
      await fixture.showCard(tester);
      expect(find.text('Повторить'), findsOneWidget);
      expect(find.text('Обновить'), findsNothing);
      expect(find.text('Перезапустить'), findsNothing);
      fixture.updates.result = UpdateResult.identityConflict;
      fixture.desktop.report(DesktopUpdatePhase.idle);
      await tester.pumpAndSettle();
      expect(find.text('Повторить'), findsNothing);
      expect(find.text('Обновить'), findsNothing);
      expect(find.text('Проверить обновления'), findsOneWidget);
    },
  );
}
