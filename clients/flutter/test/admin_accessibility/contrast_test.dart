import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:boohtacord_desktop/src/theme.dart';
import 'package:boohtacord_desktop/src/design/action_button.dart';

import 'fixture.dart';

double contrast(Color foreground, Color background) {
  final high = foreground.computeLuminance(),
      low = background.computeLuminance();
  return (high + .05) / (low + .05);
}

void checkAction(ButtonStyle style) {
  for (final states in <Set<WidgetState>>[
    {},
    {WidgetState.hovered},
    {WidgetState.pressed},
    {WidgetState.focused},
  ]) {
    final base = Color.alphaBlend(
      style.backgroundColor!.resolve(states)!,
      GcColors.surface,
    );
    final overlay = style.overlayColor?.resolve(states) ?? Colors.transparent;
    final background = Color.alphaBlend(overlay, base);
    final actual = Color.alphaBlend(
      style.foregroundColor!.resolve(states)!,
      background,
    );
    expect(
      contrast(actual, background),
      greaterThanOrEqualTo(4.5),
      reason: states.toString(),
    );
    if (states.contains(WidgetState.focused)) {
      final border = style.side!.resolve(states)!;
      expect(contrast(border.color, GcColors.surface), greaterThanOrEqualTo(3));
      expect(border.width, greaterThanOrEqualTo(2));
    }
  }
}

void main() {
  test(
    'contrast controls reject old pairs and resolve active action states',
    () {
      expect(contrast(GcColors.accent, GcColors.content), lessThan(4.5));
      expect(contrast(GcColors.onDanger, GcColors.danger), lessThan(4.5));
      expect(contrast(GcColors.danger, GcColors.surface), lessThan(4.5));
      expect(
        contrast(GcColors.dangerText, GcColors.surface),
        greaterThanOrEqualTo(4.5),
      );
      expect(
        contrast(GcColors.onDanger, GcColors.danger),
        greaterThanOrEqualTo(3),
      );
      for (final variant in ActionButtonVariant.values) {
        final action = ActionButton(
          label: 'Тест',
          variant: variant,
          onPressed: () {},
        );
        checkAction(action.style);
      }
    },
  );

  testWidgets(
    'actual dark admin text and focus controls meet contrast and visible-outline thresholds',
    (tester) async {
      await mountAdmin(tester);
      for (final foreground in [
        GcColors.text,
        GcColors.textSecondary,
        GcColors.muted,
        GcColors.success,
        GcColors.dangerText,
      ]) {
        expect(
          contrast(foreground, GcColors.content),
          greaterThanOrEqualTo(4.5),
        );
      }
      expect(
        contrast(GcColors.onAccent, GcColors.accent),
        greaterThanOrEqualTo(4.5),
      );
      expect(
        contrast(GcColors.focus, GcColors.surface),
        greaterThanOrEqualTo(3),
      );
      final save = find.byKey(const ValueKey('save-account:account-a'));
      await tester.ensureVisible(save);
      final theme = Theme.of(tester.element(save));
      final refresh = find.widgetWithText(FilledButton, 'Обновить');
      checkAction(tester.widget<FilledButton>(refresh).style!);
      expect(theme.brightness, Brightness.dark);
      final border = theme.filledButtonTheme.style!.side!.resolve({
        WidgetState.focused,
      })!;
      expect(border.color, GcColors.focus);
      expect(border.width, greaterThanOrEqualTo(2));
      expect(
        theme.filledButtonTheme.style!.minimumSize!.resolve({}),
        const Size(44, 44),
      );
    },
  );
}
