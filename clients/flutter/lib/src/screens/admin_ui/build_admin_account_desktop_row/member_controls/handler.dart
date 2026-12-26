import '../../account_draft/controls.dart';
import '../../account_draft/actions.dart';
import '../actions/handler.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';
import '../../account_draft/model.dart';

extension RenderAdminMemberControlsAction on AdminScreenStateContext {
  bool adminSharesVoice(AdminAccount account) =>
      widget.state.voiceChannel != null &&
      widget.state.room?.remoteParticipants.values.any((participant) {
            return participant.metadata == 'account:${account.accountId}';
          }) ==
          true;

  List<Widget> renderAdminMemberControls(
    AdminAccount account,
    AdminAccountDraft? draft,
    bool busy,
    bool sameVoiceParticipant,
  ) => [
    SizedBox(
      width: MediaQuery.textScalerOf(context).scale(184),
      child: DropdownButtonFormField<String>(
        key: ValueKey('role:${account.accountId}:${draft?.role}'),
        initialValue: draft?.role,
        isExpanded: true,
        decoration: const InputDecoration(
          isDense: true,
          border: InputBorder.none,
          contentPadding: EdgeInsets.zero,
        ),
        items: const [
          DropdownMenuItem(value: 'MEMBER', child: Text('Участник')),
          DropdownMenuItem(
            value: 'ADMINISTRATOR',
            child: Text('Администратор'),
          ),
        ],
        onChanged: busy || draft == null
            ? null
            : (value) {
                if (value != null) {
                  adminEditDraft(account, () => draft.role = value);
                }
              },
      ),
    ),
    Column(
      children: [
        const Text('Блокировка', style: TextStyle(fontSize: 12)),
        Semantics(
          label: 'Заблокировать после сохранения',
          child: Switch(
            focusNode: adminAccountSwitchFocusNodes.putIfAbsent(
              account.accountId,
              FocusNode.new,
            ),
            value: draft?.blocked ?? account.blocked,
            onChanged: busy || draft == null
                ? null
                : (value) =>
                      adminEditDraft(account, () => draft.blocked = value),
          ),
        ),
      ],
    ),
    const SizedBox(width: 8),
    adminAccessBadge(account.blocked),
    const SizedBox(width: 4),
    adminApplyAccountButton(account),
    const SizedBox(width: 4),
    renderAdminMemberActions(account, busy, draft, sameVoiceParticipant),
  ];
}
