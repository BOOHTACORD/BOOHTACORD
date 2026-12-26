part of 'admin_scenarios.dart';

// Channels uses the synchronous workspace topology. Hold the real create
// command there; all other tabs hold their own first read instead.
void _responseStates() {
  for (final section in AdminSection.values) {
    testWidgets('admin ${section.name} distinguishes loading from error', (
      tester,
    ) async {
      final api = ScenarioAdminApi(hold: section);
      final flow = await _mount(tester, api, section);
      final create = find.widgetWithText(FilledButton, 'Создать раздел');
      if (section == AdminSection.channels) {
        await tester.enterText(find.byType(TextField).first, 'Раздел');
        flow.record(CaptureStep.enterFixtureName);
        await flow.tap(create, CaptureStep.confirm);
      }
      flow.record(CaptureStep.holdResponse);
      final id = 'flutter-admin-${section.name}';
      await flow.checkpoint(
        '$id-loading',
        'loading',
        () =>
            api.requested &&
            !api.release.isCompleted &&
            _active(tester, section) &&
            switch (section) {
              AdminSection.channels =>
                tester.widget<FilledButton>(create).onPressed == null,
              AdminSection.guild => _has('Загружаем…'),
              AdminSection.members => _key(
                'admin-members-loading',
              ).evaluate().isNotEmpty,
              AdminSection.audit => _key(
                'admin-audit-loading',
              ).evaluate().isNotEmpty,
              _ => find.byType(CircularProgressIndicator).evaluate().isNotEmpty,
            },
      );
      expect(ready(tester, section), isFalse);
      api.release.complete();
      flow.record(CaptureStep.failResponse);
      final error = switch (section) {
        AdminSection.media => 'Не удалось загрузить показатели.',
        AdminSection.guild => 'Не удалось загрузить настройки.',
        AdminSection.roles => 'Сервис временно не отвечает.',
        _ => 'Форма недоступна.',
      };
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.textContaining(error),
        250,
        maxScrolls: 15,
        scrollable: find
            .byWidgetPredicate(
              (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
            )
            .first,
      );
      await flow.checkpoint(
        '$id-error',
        'error',
        () =>
            _active(tester, section) && _has(error) && !ready(tester, section),
      );
    });
  }

  // Empty N/A: a guild always has settings, roles include MEMBER and ADMIN,
  // and a readiness response requires a complete set of service probes.
  for (final section in [
    AdminSection.members,
    AdminSection.audit,
    AdminSection.media,
    AdminSection.channels,
  ]) {
    testWidgets('admin ${section.name} empty', (tester) async {
      final api = ScenarioAdminApi(empty: true);
      final flow = await _mount(tester, api, section);
      flow.record(CaptureStep.emptyResponse);
      await flow.checkpoint(
        'flutter-admin-${section.name}-empty',
        'empty',
        () =>
            _active(tester, section) &&
            !ready(tester, section) &&
            switch (section) {
              AdminSection.members => _has('Участников пока нет.'),
              AdminSection.audit => _has('Записей пока нет.'),
              AdminSection.media => _has('Свежих показателей пока нет.'),
              AdminSection.channels =>
                _has('Создать раздел') &&
                    tester
                            .widget<FilledButton>(
                              find.widgetWithText(
                                FilledButton,
                                'Создать канал',
                              ),
                            )
                            .onPressed ==
                        null,
              _ => false,
            },
      );
    });
  }
}
