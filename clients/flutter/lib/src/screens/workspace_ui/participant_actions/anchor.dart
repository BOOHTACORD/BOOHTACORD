import '../native_bindings.dart';
import 'commands.dart';
import 'surface.dart';

class ParticipantAnchor extends StatefulWidget {
  const ParticipantAnchor({
    super.key,
    required this.state,
    required this.id,
    required this.name,
    required this.profile,
    required this.child,
    required this.size,
  });
  final AppState state;
  final String id, name;
  final VoidCallback profile;
  final Widget child;
  final double size;

  @override
  State<ParticipantAnchor> createState() => _ParticipantAnchorState();
}

class _ParticipantAnchorState extends State<ParticipantAnchor> {
  final menu = MenuController();
  final button = FocusNode();
  ParticipantCommands? commands;
  FocusNode? source;
  @override
  void dispose() {
    button.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final select = ParticipantScreenAccess.of(context);
    void open([Offset? point]) {
      if (menu.isOpen) {
        menu.close();
        return;
      }
      commands = ParticipantCommands(
        widget.state,
        widget.id,
        widget.profile,
        select,
      );
      if (!commands!.current) return;
      source = button;
      menu.open(position: point);
    }

    void keyboard() {
      open();
      source = FocusManager.instance.primaryFocus;
    }

    return MenuAnchor(
      controller: menu,
      childFocusNode: button,
      style: const MenuStyle(padding: WidgetStatePropertyAll(EdgeInsets.zero)),
      menuChildren: [
        Builder(
          builder: (context) => ParticipantSurface(
            commands: commands!,
            close: menu.close,
            source: source ?? button,
          ),
        ),
      ],
      builder: (context, controller, child) => CallbackShortcuts(
        bindings: {
          const SingleActivator(LogicalKeyboardKey.contextMenu): keyboard,
          const SingleActivator(LogicalKeyboardKey.f10, shift: true): keyboard,
        },
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onSecondaryTapUp: (event) => open(event.localPosition),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Flexible(fit: FlexFit.tight, child: widget.child),
              SizedBox.square(
                dimension: widget.size,
                child: IconButton(
                  key: ValueKey('member-actions:${widget.id}'),
                  focusNode: button,
                  tooltip: 'Действия участника: ${widget.name}',
                  onPressed: () => open(),
                  padding: EdgeInsets.zero,
                  icon: const Icon(Icons.more_horiz, size: 18),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
