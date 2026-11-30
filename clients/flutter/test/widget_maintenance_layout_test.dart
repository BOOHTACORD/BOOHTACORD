import 'dart:io';
import 'dart:ui' as ui;

import 'package:boohtacord_desktop/src/app.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('maintenance banner has no safe-area gap before workspace', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 800);
    tester.view.padding = const FakeViewPadding(top: 48);
    tester.view.viewPadding = const FakeViewPadding(top: 48);
    addTearDown(tester.view.reset);
    final state = AppState(ApiClient())
      ..maintenanceActive = true
      ..phase = AppPhase.ready;
    final captureDirectory =
        Platform.environment['BOOHTACORD_VISUAL_CAPTURE_DIR'];
    if (captureDirectory != null && captureDirectory.isNotEmpty) {
      await (FontLoader(
        'Inter',
      )..addFont(rootBundle.load('assets/fonts/InterVariable.ttf'))).load();
      final flutterRoot = Platform.environment['FLUTTER_ROOT'];
      expect(flutterRoot, isNotNull);
      final iconFont = File(
        '$flutterRoot/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
      );
      expect(iconFont.existsSync(), isTrue);
      await (FontLoader('MaterialIcons')..addFont(
            Future.value(ByteData.sublistView(iconFont.readAsBytesSync())),
          ))
          .load();
    }
    final captureKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: captureKey,
        child: BoohtacordApp(state: state),
      ),
    );
    await tester.pumpAndSettle();

    final banner = tester.getRect(
      find.byKey(const ValueKey('maintenance-banner')),
    );
    final header = tester.getRect(
      find.byKey(const ValueKey('workspace-header')),
    );
    expect(banner.top, tester.view.viewPadding.top);
    expect(header.top, banner.bottom);
    expect(tester.takeException(), isNull);

    if (captureDirectory != null && captureDirectory.isNotEmpty) {
      final boundary = tester.renderObject<RenderRepaintBoundary>(
        find.byKey(captureKey),
      );
      final bytes = await tester.runAsync(() async {
        final image = await boundary.toImage(pixelRatio: 1);
        try {
          final data = await image.toByteData(format: ui.ImageByteFormat.png);
          if (data == null) throw StateError('Flutter returned no PNG bytes');
          return data.buffer.asUint8List();
        } finally {
          image.dispose();
        }
      });
      expect(bytes, isNotNull);
      Directory(captureDirectory).createSync(recursive: true);
      File('$captureDirectory/maintenance-banner-safe-area-390x800.png')
          .writeAsBytesSync(bytes!);
    }

    await tester.pumpWidget(const SizedBox.shrink());
    state.dispose();
  });

  testWidgets('renders reset completion for a valid one-use link', (
    tester,
  ) async {
    final state = AppState(ApiClient());
    state.phase = AppPhase.signedOut;
    final token = List.filled(43, 'a').join();
    state.openPasswordResetLink(
      'https://v.bootybay.ru/reset-password#token=$token',
    );
    await tester.pumpWidget(BoohtacordApp(state: state));

    expect(find.text('Новый пароль'), findsNWidgets(2));
    expect(find.text('Повторите пароль'), findsOneWidget);
    expect(find.text('Изменить пароль'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    state.dispose();
  });
}
