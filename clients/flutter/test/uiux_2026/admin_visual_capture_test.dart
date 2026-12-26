import 'dart:ui' show Tristate;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/features/admin/shell/section_tabs.dart';
import 'package:boohtacord_desktop/src/screens/admin_screen.dart';
import 'package:boohtacord_desktop/src/theme.dart';

import 'admin_scenarios.dart';
import 'capture_support.dart';

part 'admin_visual_layout.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  for (final profile in [
    (
      name: 'mobile',
      size: const Size(393, 852),
      pixelRatio: 3.0,
      textScale: 1.0,
      compact: true,
    ),
    (
      name: 'mobile-large-text',
      size: const Size(393, 852),
      pixelRatio: 3.0,
      textScale: 2.0,
      compact: true,
    ),
    (
      name: 'desktop',
      size: const Size(1440, 900),
      pixelRatio: 2.0,
      textScale: 1.0,
      compact: false,
    ),
  ]) {
    testWidgets(
      'captures every production Flutter admin section at ${profile.name}',
      (tester) async {
        tester.view.devicePixelRatio = profile.pixelRatio;
        tester.view.physicalSize = Size(
          profile.size.width * profile.pixelRatio,
          profile.size.height * profile.pixelRatio,
        );
        addTearDown(tester.view.reset);
        await loadUiuxVisualCaptureFonts();

        final api = ScenarioAdminApi();
        final state = AppState(api)..topology = api.current;
        addTearDown(state.dispose);
        final captureKey = ValueKey('uiux-admin-capture-${profile.name}');
        await tester.pumpWidget(
          MaterialApp(
            theme: guildTheme().copyWith(
              platform: profile.compact
                  ? TargetPlatform.android
                  : TargetPlatform.windows,
            ),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: TextScaler.linear(profile.textScale)),
              child: child!,
            ),
            debugShowCheckedModeBanner: false,
            home: RepaintBoundary(
              key: captureKey,
              child: Scaffold(body: AdminScreen(state: state)),
            ),
          ),
        );
        await tester.pumpAndSettle();

        _verifyMembersLayout(tester, profile.compact, profile.textScale);

        final flow = CaptureScenario(
          tester,
          find.byKey(captureKey),
          scale: profile.textScale,
        );
        for (final section in AdminSection.values) {
          final tab = find.byKey(ValueKey('admin-section-tab-${section.name}'));
          await flow.tap(tab, openSection(section));
          await flow.checkpoint(
            'flutter-admin-${section.name}-${profile.name}-${profile.size.width.toInt()}x${profile.size.height.toInt()}',
            'ready',
            () => ready(tester, section),
          );
          expect(
            tester
                    .getSemantics(tab)
                    .getSemanticsData()
                    .flagsCollection
                    .isSelected ==
                Tristate.isTrue,
            isTrue,
            reason: '${section.name} is the active admin tab',
          );
          expect(tester.takeException(), isNull, reason: section.name);
          _verifySectionLayout(
            tester,
            section,
            profile.compact,
            profile.textScale,
          );
        }
      },
    );
  }
  adminStateScenarios();
}
