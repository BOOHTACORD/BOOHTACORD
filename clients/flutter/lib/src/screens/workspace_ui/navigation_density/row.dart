import '../../../features/workspace/navigation/density/owner.dart';
import '../native_bindings.dart';
import '../workspace_screen/near_voice/layout.dart';
import 'preference.dart';

/// Density changes must not replace the Scrollable or lose the first visible row.
class NavigationRow extends StatelessWidget {
  const NavigationRow({super.key, required this.state, required this.builder});
  final AppState state;
  final Widget Function(NavigationDensity? density) builder;

  @override
  Widget build(BuildContext context) {
    if (!desktopShell(context)) return builder(null);
    final owner = navigationDensity(state);
    return ListenableBuilder(
      listenable: owner,
      builder: (context, _) =>
          _RowAnchor(density: owner.value, child: builder(owner.value)),
    );
  }
}

class _RowAnchor extends StatefulWidget {
  const _RowAnchor({required this.density, required this.child});
  final NavigationDensity density;
  final Widget child;

  @override
  State<_RowAnchor> createState() => _RowAnchorState();
}

class _RowAnchorState extends State<_RowAnchor> {
  @override
  void didUpdateWidget(_RowAnchor oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.density == oldWidget.density) return;
    final scroll = Scrollable.maybeOf(context, axis: Axis.vertical);
    final box = context.findRenderObject();
    final viewport = scroll?.context.findRenderObject();
    if (scroll == null ||
        viewport == null ||
        box is! RenderBox ||
        !box.hasSize) {
      return;
    }
    final offset = scroll.position.pixels;
    final top = box.localToGlobal(Offset.zero, ancestor: viewport).dy;
    if (top > 0 || top + box.size.height <= 0 || offset <= 0) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !scroll.mounted || !viewport.attached || !box.attached) {
        return;
      }
      final position = scroll.position;
      if (position.pixels != offset || position.isScrollingNotifier.value) {
        return;
      }
      final delta = box.localToGlobal(Offset.zero, ancestor: viewport).dy - top;
      position.jumpTo(
        (offset + delta).clamp(
          position.minScrollExtent,
          position.maxScrollExtent,
        ),
      );
    });
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
