part of 'tabs.dart';

extension _TabKeys on _Tabs {
  void reveal(SearchMode m) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final tab = nodes[m]?.context;
      if (tab != null) Scrollable.ensureVisible(tab, alignment: 0.5);
    });
  }

  KeyEventResult navigate(FocusNode _, KeyEvent e) {
    if (e is! KeyDownEvent) return KeyEventResult.ignored;
    final available = nodes.keys
        .where((m) => m != SearchMode.pins || widget.pins)
        .toList();
    final index = available.indexWhere((m) => nodes[m]!.hasFocus);
    if (index < 0) return KeyEventResult.ignored;
    final next = switch (e.logicalKey) {
      LogicalKeyboardKey.arrowRight => (index + 1) % available.length,
      LogicalKeyboardKey.arrowLeft => (index - 1) % available.length,
      LogicalKeyboardKey.home => 0,
      LogicalKeyboardKey.end => available.length - 1,
      _ => null,
    };
    if (next == null) return KeyEventResult.ignored;
    nodes[available[next]]!.requestFocus();
    reveal(available[next]);
    return KeyEventResult.handled;
  }

  Widget tab(SearchMode m) {
    final active = widget.mode == m;
    final node = nodes[m]!..skipTraversal = !active;
    return Semantics(
      selected: active,
      child: Tooltip(
        message: m.label,
        excludeFromSemantics: true,
        child: TextButton(
          key: ValueKey('search-tab-${m.name}'),
          focusNode: node,
          style: TextButton.styleFrom(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            foregroundColor: active ? GcColors.text : GcColors.textSecondary,
            backgroundColor: active ? GcColors.raised : null,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(8),
            ),
          ),
          onPressed: m == SearchMode.pins && !widget.pins
              ? null
              : () {
                  node.requestFocus();
                  widget.select(m);
                  reveal(m);
                },
          child: Text(
            m.label,
            style: TextStyle(
              fontSize: 13,
              fontWeight: active ? FontWeight.bold : FontWeight.w500,
            ),
          ),
        ),
      ),
    );
  }
}
