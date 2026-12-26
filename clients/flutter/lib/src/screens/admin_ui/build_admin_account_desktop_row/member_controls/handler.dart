import '../../account_draft/controls.dart';
import '../actions/handler.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';
import '../../account_draft/model.dart';

extension RenderAdminMemberControlsAction on AdminScreenStateContext {
  List<Widget> renderAdminMemberControls(
    AdminAccount account,
    AdminAccountDraft? draft,
    bool busy,
    bool sameVoiceParticipant,
  ) => [
    Expanded(
      flex: 3,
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
                if (value != null) adminMutateView(() => draft.role = value);
              },
      ),
    ),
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
            : (value) => adminMutateView(() => draft.blocked = value),
      ),
    ),
    adminAccessBadge(account.blocked),
    const SizedBox(width: 4),
    adminApplyAccountButton(account),
    const SizedBox(width: 4),
    adminResetPasswordButton(account),
    renderAdminMemberActions(account, busy, draft, sameVoiceParticipant),
  ];
}
