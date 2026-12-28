import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/features/workspace/navigation/density/owner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Future<void> switchDensity(
  WidgetTester tester,
  AppState state,
  NavigationDensity density,
  Future<void> Function(WidgetTester, String)? capture,
) async {
  await tester.tap(find.text('Member').hitTestable());
  await tester.pumpAndSettle();
  expect(state.workspacePanel, WorkspacePanel.profile);
  final target = density == NavigationDensity.compact ? 'Компактная' : 'Обычная';
  if (state.workspace.density.value == density) {
    final other = find.text(target == 'Компактная' ? 'Обычная' : 'Компактная');
    await tester.ensureVisible(other);
    await tester.pumpAndSettle();
    await tester.tap(other.hitTestable());
    await tester.pumpAndSettle();
    expect(state.workspace.density.value, isNot(density));
  }
  final option = find.text(target);
  await tester.ensureVisible(option);
  await tester.pumpAndSettle();
  expect(option.hitTestable(), findsOneWidget);
  await tester.tap(option);
  await tester.pumpAndSettle();
  expect(state.workspace.density.value, density);
  expect(
    tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, target)).selected,
    isTrue,
  );
  await capture?.call(tester, 'density-${density.name}');
  await tester.tap(find.byTooltip('Закрыть настройки').hitTestable());
  await tester.pumpAndSettle();
  expect(state.workspacePanel, WorkspacePanel.none);
}
