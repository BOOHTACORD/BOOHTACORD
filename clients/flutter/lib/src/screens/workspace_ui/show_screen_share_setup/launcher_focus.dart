import 'package:flutter/material.dart';

/// Record the pointer opener before the modal takes focus. Flutter already
/// restores keyboard focus when the setup route closes.
class SetupLauncherFocus extends StatefulWidget {
  const SetupLauncherFocus({super.key, required this.builder});

  final Widget Function(FocusNode) builder;

  @override
  State<SetupLauncherFocus> createState() => _SetupLauncherFocusState();
}

class _SetupLauncherFocusState extends State<SetupLauncherFocus> {
  final focus = FocusNode();

  @override
  void dispose() {
    focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Listener(
    onPointerDown: (_) => focus.requestFocus(),
    child: widget.builder(focus),
  );
}
