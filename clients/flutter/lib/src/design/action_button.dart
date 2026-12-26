import 'package:flutter/material.dart';

import '../theme.dart';

enum ActionButtonVariant { primary, secondary, destructive }

class ActionButton extends StatelessWidget {
  const ActionButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = ActionButtonVariant.primary,
    this.loading = false,
    this.autofocus = false,
    this.icon,
    this.semanticLabel,
    this.loadingLabel = 'Выполняется…',
    this.focusNode,
    this.buttonKey,
  });

  final String label;
  final VoidCallback? onPressed;
  final ActionButtonVariant variant;
  final bool loading;
  final bool autofocus;
  final IconData? icon;
  final String? semanticLabel;
  final String loadingLabel;
  final FocusNode? focusNode;
  final Key? buttonKey;

  ButtonStyle get style {
    final (background, foreground) = switch (variant) {
      ActionButtonVariant.primary => (GcColors.accent, GcColors.onAccent),
      ActionButtonVariant.secondary => (GcColors.surface, GcColors.accentText),
      ActionButtonVariant.destructive => (
        GcColors.dangerSolid,
        GcColors.onDanger,
      ),
    };
    return FilledButton.styleFrom(
      minimumSize: const Size(
        GcLayout.touchTargetSize,
        GcLayout.touchTargetSize,
      ),
      backgroundColor: background,
      foregroundColor: foreground,
      disabledBackgroundColor: GcColors.surface,
      disabledForegroundColor: loading ? GcColors.text : GcColors.disabled,
      overlayColor: variant == ActionButtonVariant.secondary
          ? GcColors.accentText
          : Colors.black,
    ).copyWith(
      side: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.focused)) {
          return const BorderSide(color: GcColors.focus, width: 2);
        }
        if (states.contains(WidgetState.disabled) ||
            variant == ActionButtonVariant.secondary) {
          return const BorderSide(color: GcColors.muted);
        }
        return BorderSide.none;
      }),
    );
  }

  @override
  Widget build(BuildContext context) {
    final text = Text(
      label,
      textAlign: TextAlign.center,
      semanticsLabel: semanticLabel,
    );
    return FilledButton(
      key: buttonKey,
      focusNode: focusNode,
      autofocus: autofocus,
      onPressed: loading ? null : onPressed,
      style: style,
      child: Semantics(
        liveRegion: loading,
        value: loading ? loadingLabel : null,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            if (icon == null)
              text
            else
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    loading ? Icons.hourglass_top : icon,
                    size: GcLayout.iconSize,
                  ),
                  const SizedBox(width: GcSpacing.x2),
                  Flexible(child: text),
                ],
              ),
            if (loading && icon == null)
              const Positioned(
                bottom: -4,
                left: 0,
                right: 0,
                child: ExcludeSemantics(
                  child: LinearProgressIndicator(
                    minHeight: 2,
                    color: GcColors.accentText,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
