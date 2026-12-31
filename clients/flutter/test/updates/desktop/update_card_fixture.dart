import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:boohtacord_desktop/src/features/updates/api.dart';
import 'package:boohtacord_desktop/src/features/updates/controller.dart';
import 'package:boohtacord_desktop/src/features/updates/identity.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/artifact.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/coordinator.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/native_adapter.dart';
import 'package:boohtacord_desktop/src/features/updates/desktop/staging.dart';
import 'package:boohtacord_desktop/src/features/updates/status_card.dart';
import 'package:boohtacord_desktop/src/features/updates/scope.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class _NoInstall extends Fake implements DesktopNativeUpdater {}

class UpdateCardFixture {
  static const identity = NativeUpdateIdentity(
    LocalUpdateIdentity(
      releaseId: 'win1',
      releaseOrder: 1,
      version: '1.0.0',
      installedVersion: '1.0.1',
      installedBuild: '5',
    ),
    UpdateSelector.windows('x64'),
    UpdateEnvironment(osVersion: '10.0', arch: 'x64'),
  );
  late TestDesktopCoordinator desktop;
  late UpdateController updates;
  int checks = 0;
  UpdateCardFixture() {
    desktop = TestDesktopCoordinator(
      trust: ArtifactTrust({}),
      local: identity.local,
      selector: identity.selector,
      environment: identity.environment,
      store: DesktopUpdateStore(Directory.systemTemp),
      native: _NoInstall(),
      currentScope: () => 'test',
      checkpoint: (_, _) async {},
      shutdown: () async {},
    );
    updates = UpdateController(
      api: UpdateApi(
        baseUrl: () => 'https://invalid.local',
        client: MockClient((_) async {
          checks++;
          return http.Response('', 503);
        }),
      ),
      identity: identity,
      desktop: desktop,
    );
  }
  Future<void> showCard(WidgetTester tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: UpdateScope(
            controller: updates,
            child: const SingleChildScrollView(child: ClientUpdateStatusCard()),
          ),
        ),
      ),
    );
  }
}

class TestDesktopCoordinator extends DesktopUpdateCoordinator {
  TestDesktopCoordinator({
    required super.trust,
    required super.local,
    required super.selector,
    required super.environment,
    required super.store,
    required super.native,
    required super.currentScope,
    required super.checkpoint,
    required super.shutdown,
  });

  void report(DesktopUpdatePhase next, {int bytes = 0, int size = 0}) {
    phase = next;
    total = size;
    received = bytes;
    notifyListeners();
  }

  int restarts = 0;
  @override
  Future<void> restart() async {
    restarts++;
  }
}
