import 'dart:async';
import 'dart:ui' show PointerDeviceKind;

import 'package:flutter/services.dart';
import 'package:boohtacord_desktop/src/features/workspace/topology_mutations/model.dart';
import 'package:boohtacord_desktop/src/screens/workspace_ui/channel_row/component.dart';
import 'package:boohtacord_desktop/src/widgets/topology_actions/buttons.dart';
import 'package:boohtacord_desktop/src/app_state.dart';
import 'package:boohtacord_desktop/src/features/authorization/permissions/model.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:boohtacord_desktop/src/services/screen_share_quality.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:boohtacord_desktop/src/widgets/screen_share_setup_dialog.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'capture_support.dart';

part 'topology_fixture.dart';
part 'topology_create.dart';
part 'topology_channel_commands.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('production topology commands retain intent and focus', (
    tester,
  ) async {
    await loadUiuxVisualCaptureFonts();
    tester.view.devicePixelRatio = 2;
    tester.view.physicalSize = const Size(2880, 1800);
    addTearDown(tester.view.reset);
    final api = _TopologyApi();
    final state = await _topologyState(api);
    final rootKey = GlobalKey();
    await tester.pumpWidget(
      RepaintBoundary(
        key: rootKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: guildTheme().copyWith(platform: TargetPlatform.windows),
          home: Scaffold(
            body: SizedBox(
              width: 350,
              child: Column(
                children: [
                  TopologyCreateButton(state: state, category: _category),
                  for (final channel in _category.channels)
                    WorkspaceChannelRow(
                      state: state,
                      channel: channel,
                      selected: false,
                      voiceConnected: false,
                      onTap: () => fail('row navigation during menu command'),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    final flow = CaptureScenario(tester, find.byKey(rootKey));
    await _createText(flow, api);
    await _channelCommands(flow, state, api);
  });

  testWidgets('mobile screen sharing setup at 2x', (tester) async {
    await loadUiuxVisualCaptureFonts();
    final rootKey = GlobalKey();
    addTearDown(tester.view.reset);
    tester.view.physicalSize = const Size(786, 1704);
    tester.view.devicePixelRatio = 2;
    await tester.pumpWidget(
      RepaintBoundary(
        key: rootKey,
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: guildTheme(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: const TextScaler.linear(2),
              viewInsets: const EdgeInsets.only(bottom: 280),
            ),
            child: child!,
          ),
          home: Scaffold(
            body: Builder(
              builder: (context) => Center(
                child: FilledButton(
                  onPressed: () => ScreenShareSetupDialog.show(
                    context,
                    initialQuality: ScreenShareQuality.balanced,
                    allowSourceSelection: false,
                  ),
                  child: const Text('Открыть'),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Открыть'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byTooltip('Закрыть'), findsOneWidget);
    expect(find.byKey(const ValueKey('start-screen-share')), findsOneWidget);
    final flow = CaptureScenario(tester, find.byKey(rootKey), scale: 2);
    flow.record(CaptureStep.openSetup);
    await flow.checkpoint(
      'flutter-screen-share-mobile-ime-2x-393x852',
      'ready',
      () =>
          find.byKey(const ValueKey('start-screen-share')).evaluate().length ==
          1,
    );
  });
}
