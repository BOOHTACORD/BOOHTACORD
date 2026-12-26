import 'package:flutter/material.dart';

class MessagePopupActions extends InheritedWidget {
  const MessagePopupActions({
    super.key,
    required this.popup,
    required this.onOpen,
    required this.onClose,
    required this.onReact,
    required this.onPin,
    required super.child,
  });

  final GlobalKey<PopupMenuButtonState<String>> popup;
  final VoidCallback onOpen, onClose;
  final VoidCallback? onReact, onPin;

  @override
  bool updateShouldNotify(MessagePopupActions oldWidget) =>
      popup != oldWidget.popup ||
      onReact != oldWidget.onReact ||
      onPin != oldWidget.onPin;
}

class WorkspaceMessageActionPopupButton extends StatefulWidget {
  const WorkspaceMessageActionPopupButton({
    super.key,
    required this.mobile,
    required this.items,
    required this.onSelected,
  });

  final bool mobile;
  final List<PopupMenuEntry<String>> items;
  final ValueChanged<String> onSelected;

  @override
  State<WorkspaceMessageActionPopupButton> createState() =>
      _WorkspaceMessageActionPopupButtonState();
}

class _WorkspaceMessageActionPopupButtonState
    extends State<WorkspaceMessageActionPopupButton> {
  late final _focusNode = FocusNode(debugLabel: 'message-actions-trigger');

  @override
  void dispose() {
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final extra = context
        .dependOnInheritedWidgetOfExactType<MessagePopupActions>();
    final targetSize = widget.mobile ? 48.0 : 40.0;
    return Focus(
      focusNode: _focusNode,
      child: PopupMenuButton<String>(
        key: extra?.popup,
        tooltip: 'Действия с сообщением',
        onOpened: extra?.onOpen,
        onCanceled: () {
          extra?.onClose();
          _focusNode.requestFocus();
        },
        onSelected: (action) {
          _focusNode.requestFocus();
          extra?.onClose();
          switch (action) {
            case 'react':
              extra?.onReact?.call();
            case 'pin':
              extra?.onPin?.call();
            default:
              if (widget.items.any((entry) => entry.represents(action))) {
                widget.onSelected(action);
              }
          }
        },
        itemBuilder: (_) => [
          ...widget.items,
          if (extra?.onReact != null)
            const PopupMenuItem(
              value: 'react',
              child: Text('Добавить реакцию'),
            ),
          if (extra?.onPin != null)
            const PopupMenuItem(
              value: 'pin',
              child: Text('Закрепить сообщение'),
            ),
        ],
        style: ButtonStyle(
          tapTargetSize: widget.mobile
              ? MaterialTapTargetSize.padded
              : MaterialTapTargetSize.shrinkWrap,
        ),
        child: Semantics(
          label: 'Действия с сообщением',
          button: true,
          child: SizedBox.square(
            dimension: targetSize,
            child: const Icon(Icons.more_horiz, size: 18),
          ),
        ),
      ),
    );
  }
}
