part of 'capture_support.dart';

enum CaptureStep {
  openGuild,
  openRoles,
  openChannels,
  openAudit,
  openMedia,
  openReadiness,
  openMembers,
  openMenu,
  createText,
  selectArchive,
  selectClose,
  cancel,
  confirm,
  changeTarget,
  holdResponse,
  releaseResponse,
  failResponse,
  emptyResponse,
  refresh,
  editMember,
  changeMember,
  enterFixtureName,
  openSetup,
  pressEnter,
  verifyNoMutation,
  verifyMutation,
  verifyDisabled,
  verifyFocus,
  wait,
}

class CaptureScenario {
  CaptureScenario(this.tester, this.boundary, {this.scale = 1});
  final WidgetTester tester;
  final Finder boundary;
  final double scale;
  final _steps = <String>[];

  String lastState = 'unmatched';

  void record(CaptureStep step) => _steps.add(step.name);

  Future<void> tap(Finder control, CaptureStep action) async {
    await tester.ensureVisible(control);
    await tester.tap(control);
    record(action);
    await tester.pump();
  }

  Future<void> waitFor(String expected, bool Function() predicate) async {
    // One finite virtual time budget, including indefinitely animated spinners.
    for (var frame = 0; frame < 60; frame++) {
      await tester.pump(const Duration(milliseconds: 50));
      if (predicate()) {
        record(CaptureStep.wait);
        return;
      }
    }
    lastState =
        find.byType(CircularProgressIndicator).evaluate().isNotEmpty ||
            find.byType(LinearProgressIndicator).evaluate().isNotEmpty
        ? 'loading'
        : 'unmatched';
    throw StateError('FAIL waiting for $expected; last state: $lastState');
  }

  Future<void> checkpoint(
    String id,
    String expected,
    bool Function() predicate,
  ) async {
    try {
      await waitFor('$id/$expected', predicate);
    } on StateError {
      if (uiuxVisualCaptureEnabled) await _publish(this, id, expected, 'FAIL');
      rethrow;
    }
    expect(tester.takeException(), isNull, reason: id);
    if (uiuxVisualCaptureEnabled) await _publish(this, id, expected, 'PASS');
  }
}
