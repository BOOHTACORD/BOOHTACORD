import 'dart:io';
import 'dart:ui' as ui;

import 'package:boohtacord_desktop/src/desktop_window_options.dart';
import 'package:flutter/foundation.dart' show ValueKey;
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:window_manager/window_manager.dart';

import '../test/conversation_scope/desktop_return_test.dart'
    show registerDesktopReturn;

import '../test/conversation_scope/minimum_text_test.dart'
    show registerMinimumText;

Future<void> _resize(WidgetTester tester, Size target) async {
  await windowManager.setSize(target);
  Size logical() => tester.view.physicalSize / tester.view.devicePixelRatio;
  double distance() => Offset(
    logical().width - target.width,
    logical().height - target.height,
  ).distance;
  if (target == desktopWindowOptions.minimumSize) {
    await tester.pumpAndSettle();
    debugPrint(
      'DM minimum client ${logical()} DPR ${tester.view.devicePixelRatio}',
    );
    await _capture(tester, 'minimum');
    expect(
      find.byKey(const ValueKey('near-voice-trigger')).hitTestable(),
      findsOneWidget,
    );
    await tester.tap(find.byKey(const ValueKey('near-voice-trigger')));
    await tester.pumpAndSettle();
    expect(
      find.byTooltip('Выйти из голосового канала').hitTestable(),
      findsOneWidget,
    );
    await _capture(tester, 'conversation');
    await tester.tap(find.byTooltip('Вернуться в чат'));
    await tester.pumpAndSettle();
  }
  // setSize uses the outer window. Match the actual Flutter client area,
  // accounting for the frame and fractional Windows display scaling.
  for (var pass = 0; pass < 3; pass++) {
    await tester.pump(const Duration(milliseconds: 250));
    if (distance() <= 1) break;
    final outer = await windowManager.getSize();
    final client = logical();
    if (pass < 2) {
      await windowManager.setSize(
        Size(
          outer.width + target.width - client.width,
          outer.height + target.height - client.height,
        ),
      );
    }
  }
  expect(
    distance(),
    lessThanOrEqualTo(1),
    reason: 'Target $target, got ${logical()}',
  );
  debugPrint('DM window ${logical()} DPR ${tester.view.devicePixelRatio}');
}

Future<void> _capture(WidgetTester tester, String label) async {
  if (label.startsWith('draft-')) {
    for (final text in ['Участник', 'Повторить связь чата']) {
      final line = tester.renderObject<RenderParagraph>(find.text(text));
      expect(
        line.getMinIntrinsicWidth(line.size.height),
        lessThanOrEqualTo(line.size.width + 0.1),
        reason: text,
      );
    }
  }
  const output = String.fromEnvironment('DM_WINDOW_ARTIFACTS');
  if (output.isEmpty) return;
  final view = tester.binding.renderViews.single;
  final semantics = view.owner?.semanticsOwner?.rootSemanticsNode;
  expect(semantics, isNotNull);
  await File('$output/$label.semantics.txt')
      .writeAsString(semantics!.toStringDeep());
  final layer = view.debugLayer! as OffsetLayer;
  final image = await layer.toImage(Offset.zero & tester.view.physicalSize);
  try {
    final png = await image.toByteData(format: ui.ImageByteFormat.png);
    await File('$output/$label.png').writeAsBytes(png!.buffer.asUint8List());
  } finally {
    image.dispose();
  }
}

Future<void> main() async {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  if (!Platform.isWindows) return;
  SharedPreferences.setMockInitialValues({});
  await windowManager.ensureInitialized();
  await windowManager.waitUntilReadyToShow(desktopWindowOptions);
  registerDesktopReturn(resizeWindow: _resize, capture: _capture);
  registerMinimumText(
    sizeWindow: (t) async {
      await windowManager.setSize(desktopWindowOptions.minimumSize!);
      await t.pumpAndSettle();
      final size = t.view.physicalSize / t.view.devicePixelRatio;
      debugPrint('DM large text client $size DPR ${t.view.devicePixelRatio}');
      expect(size.width, inInclusiveRange(760, 800));
    },
    capture: _capture,
  );
}
