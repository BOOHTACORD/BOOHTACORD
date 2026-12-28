import 'package:boohtacord_desktop/src/features/admin/voice_admission/closure.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'admin_accessibility/fixture.dart';
import 'admin_topology_tasks_test.dart' show topology, tap;
import 'uiux_2026/capture_support.dart';

class _Inspection extends AccessibleAdminApi {
  int reads = 0;
  @override
  Future<VoiceClosure> inspectVoiceClosure(String channelId) async {
    expect(channelId, 'voice');
    reads++;
    return VoiceClosure.read({
      'phase': 'revoke_pending',
      'admission_closed': true,
      'pending_revocations': 2,
      'room_empty': null,
      'detail': 'sfu_unavailable',
      'checked_at': '2026-12-28T15:00:00Z',
    });
  }
}

void main() {
  testWidgets('closure details keep unknown distinct and return focus', (
    t,
  ) async {
    await loadUiuxVisualCaptureFonts();
    final api = _Inspection()..current = topology;
    await mountAdmin(
      t,
      api: api,
      size: const Size(1440, 900),
      platform: TargetPlatform.windows,
    );
    await tap(t, 'admin-section-tab-channels');
    await tap(t, 'admin-topology-channel:voice');
    await tap(t, 'admin-task-danger');
    final check = find.text('Проверить состояние');
    await t.ensureVisible(check);
    await t.pumpAndSettle();
    await t.tap(check);
    await t.pumpAndSettle();
    expect(api.reads, 1);
    expect(find.textContaining('нет данных'), findsOneWidget);
    expect(find.text('Закрыть вход'), findsNothing);
    final details = find.text('Технические сведения');
    await t.ensureVisible(details);
    Focus.of(t.element(details)).requestFocus();
    await t.pumpAndSettle();
    await captureUiuxBoundary(
      t,
      find.byType(RepaintBoundary).first,
      fileName: 'closure.png',
      pixelRatio: 1,
    );
    for (final key in [LogicalKeyboardKey.enter, LogicalKeyboardKey.space]) {
      await t.sendKeyEvent(key);
      await t.pumpAndSettle();
      expect(find.textContaining('Этап — revoke_pending'), findsOneWidget);
      expect(find.textContaining('sfu_unavailable'), findsNothing);
      await t.sendKeyEvent(LogicalKeyboardKey.escape);
      await t.pumpAndSettle();
      expect(Focus.of(t.element(details)).hasFocus, isTrue);
    }
    expect(api.reads, 1);
  });
}
