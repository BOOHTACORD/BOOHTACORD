import 'package:boohtacord_desktop/src/design/action_button.dart';

import '../../../kick/feedback.dart';
import '../../../../native_bindings.dart';
import '../../../lifecycle/context.dart';

extension MemberModeration on WorkspaceMemberProfilePopoverStateContext {
  List<Widget> moderation(bool canKick, RemoteParticipant? participant) => [
    if (canKick &&
        participant != null &&
        kickFeedback?.step != KickStep.blocked) ...[
      const SizedBox(height: GcSpacing.x2),
      ActionButton(
        focusNode: kickFocus,
        onPressed: () => workspaceKick(participant),
        variant: kickFeedback?.step == KickStep.check
            ? ActionButtonVariant.secondary
            : ActionButtonVariant.destructive,
        loading: workspaceKicking,
        loadingLabel: kickFeedback?.step == KickStep.check
            ? 'Проверяем состав канала…'
            : 'Отключаем…',
        label: workspaceKicking
            ? (kickFeedback?.step == KickStep.check
                  ? 'Проверяем…'
                  : 'Отключаем…')
            : switch (kickFeedback?.step) {
                KickStep.retry => 'Повторить отключение',
                KickStep.check => 'Проверить состояние',
                _ => 'Отключить от голоса',
              },
      ),
    ],
    if (kickFeedback case final feedback? when !workspaceKicking)
      Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Semantics(
          liveRegion: true,
          child: Text(
            feedback.message,
            style: TextStyle(
              color: feedback.success ? GcColors.success : GcColors.dangerText,
            ),
          ),
        ),
      ),
  ];
}
