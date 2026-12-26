import '../native_bindings.dart';
import '../message_context_menu/component.dart';

String? composerBlockReason(
  TextEditingValue value,
  bool pending,
  bool hasFiles,
) {
  if (!value.composing.isCollapsed) return 'Завершите ввод текста';
  if (pending) return 'Дождитесь загрузки вложений';
  final body = value.text.trim();
  if (body.isEmpty && !hasFiles) return 'Введите сообщение или прикрепите файл';
  if (body.runes.length > 8000) return 'Допустимо не более 8000 символов';
  return null;
}

void showComposerReason(BuildContext context, String reason) {
  ScaffoldMessenger.maybeOf(context)
    ?..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(reason)));
}

CallbackShortcuts composeMessage({
  required TextEditingController controller,
  required FocusNode focus,
  required bool compact,
  required BorderRadius composerBorderRadius,
  required bool pending,
  required bool hasFiles,
  required Widget actions,
  required String sendLabel,
  required VoidCallback send,
  required Future<void> Function() paste,
}) => CallbackShortcuts(
  bindings: {
    const SingleActivator(LogicalKeyboardKey.enter, includeRepeats: false):
        send,
    const SingleActivator(LogicalKeyboardKey.enter, shift: true): () {
      final value = controller.value;
      if (!value.composing.isCollapsed || !value.selection.isValid) return;
      controller.value = value.replaced(value.selection, '\n');
    },
    const SingleActivator(LogicalKeyboardKey.keyV, control: true): paste,
    const SingleActivator(LogicalKeyboardKey.keyV, meta: true): paste,
    const SingleActivator(LogicalKeyboardKey.insert, shift: true): paste,
  },
  child: ValueListenableBuilder<TextEditingValue>(
    valueListenable: controller,
    builder: (context, value, child) {
      final length = value.text.trim().runes.length;
      final reason = composerBlockReason(value, pending, hasFiles);
      return TextField(
        focusNode: focus,
        controller: controller,
        contextMenuBuilder: (context, editableTextState) =>
            workspaceMessageContextMenu(context, editableTextState, paste),
        onEditingComplete: () {},
        textInputAction: TextInputAction.send,
        minLines: 1,
        maxLines: 5,
        onSubmitted: (_) => send(),
        decoration: InputDecoration(
          isDense: true,
          filled: true,
          fillColor: GcColors.raised,
          contentPadding: const EdgeInsets.symmetric(horizontal: 8),
          constraints: BoxConstraints(minHeight: compact ? 54 : 52),
          border: OutlineInputBorder(
            borderRadius: composerBorderRadius,
            borderSide: const BorderSide(color: GcColors.control),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: composerBorderRadius,
            borderSide: const BorderSide(color: GcColors.control),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: composerBorderRadius,
            borderSide: const BorderSide(color: GcColors.focus, width: 2),
          ),
          prefixIconConstraints: const BoxConstraints(
            minWidth: 44,
            minHeight: 44,
          ),
          counterText: length >= 7200 ? '$length / 8000' : null,
          errorText: length > 8000 ? 'Лимит сообщения превышен' : null,
          hintText: 'Написать сообщение…',
          prefixIcon: actions,
          suffixIcon: Semantics(
            hint: reason,
            child: IconButton(
              tooltip: sendLabel,
              onPressed: pending ? null : send,
              icon: Icon(
                Icons.send_outlined,
                color: reason == null ? GcColors.accentText : GcColors.muted,
              ),
            ),
          ),
        ),
      );
    },
  ),
);
