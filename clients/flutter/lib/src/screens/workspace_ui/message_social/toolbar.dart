import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../message_action_menu/popup_button.dart';

class MessageToolbar extends StatefulWidget {
  const MessageToolbar({
    super.key,
    required this.child,
    required this.menu,
    required this.revision,
    required this.onReply,
    required this.onPin,
    required this.reactions,
  });

  final Widget child, menu;
  final int revision;
  final VoidCallback? onReply, onPin;
  final Widget Function(bool picker)? reactions;

  @override
  State<MessageToolbar> createState() => _MessageToolbarState();
}

class _MessageToolbarState extends State<MessageToolbar> {
  var popup = GlobalKey<PopupMenuButtonState<String>>();
  final reactionTrigger = FocusNode(debugLabel: 'message-reaction-trigger');
  final row = FocusNode(debugLabel: 'message-row');
  bool hovered = false, focused = false, menuOpen = false, picker = false;
  bool fromMenu = false;

  @override
  void didUpdateWidget(MessageToolbar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.revision != oldWidget.revision) {
      // A route opened against a previous revision must not act on the new one.
      popup = GlobalKey<PopupMenuButtonState<String>>();
      menuOpen = picker = false;
    }
  }

  @override
  void dispose() {
    reactionTrigger.dispose();
    row.dispose();
    super.dispose();
  }

  void showMenu() {
    if (!menuOpen) popup.currentState?.showButtonMenu();
  }

  void togglePicker({bool viaMenu = false}) {
    if (picker) {
      setState(() => picker = false);
      if (fromMenu || reactionTrigger.context == null) {
        final trigger = popup.currentContext;
        if (trigger != null) restoreMessageActionFocus(Focus.of(trigger));
      } else {
        reactionTrigger.requestFocus();
      }
    } else {
      fromMenu = viaMenu;
      setState(() => picker = true);
    }
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final platform = Theme.of(context).platform;
      final mobile =
          platform == TargetPlatform.android || platform == TargetPlatform.iOS;
      final compact = mobile || constraints.maxWidth < 440;
      final visible = compact || hovered || focused || menuOpen || picker;

      return MouseRegion(
        onEnter: (_) => setState(() => hovered = true),
        onExit: (_) => setState(() => hovered = false),
        child: GestureDetector(
          behavior: HitTestBehavior.translucent,
          onSecondaryTap: showMenu,
          child: CallbackShortcuts(
            bindings: {
              const SingleActivator(LogicalKeyboardKey.contextMenu): showMenu,
              const SingleActivator(LogicalKeyboardKey.f10, shift: true):
                  showMenu,
              if (picker)
                const SingleActivator(LogicalKeyboardKey.escape): togglePicker,
            },
            child: Focus(
              focusNode: row,
              onFocusChange: (value) => setState(() {
                focused = value;
                if (!value && !menuOpen) picker = false;
              }),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: widget.child),
                      const SizedBox(width: 4),
                      Visibility(
                        visible: visible,
                        maintainState: true,
                        maintainAnimation: true,
                        maintainSize: true,
                        maintainFocusability: true,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (!compact && widget.onReply != null)
                              IconButton(
                                tooltip: 'Ответить',
                                onPressed: widget.onReply,
                                icon: const Icon(Icons.reply, size: 20),
                              ),
                            if (!compact && widget.reactions != null)
                              IconButton(
                                tooltip: 'Добавить реакцию',
                                focusNode: reactionTrigger,
                                onPressed: togglePicker,
                                icon: const Icon(
                                  Icons.add_reaction_outlined,
                                  size: 20,
                                ),
                              ),
                            MessagePopupActions(
                              popup: popup,
                              onOpen: () => setState(() {
                                menuOpen = true;
                                picker = false;
                              }),
                              onClose: () => setState(() => menuOpen = false),
                              onReact: widget.reactions == null
                                  ? null
                                  : () => togglePicker(viaMenu: true),
                              onPin: widget.onPin,
                              child: widget.menu,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (widget.reactions != null)
                    KeyedSubtree(
                      key: ValueKey(picker),
                      child: widget.reactions!(picker),
                    ),
                ],
              ),
            ),
          ),
        ),
      );
    },
  );
}
