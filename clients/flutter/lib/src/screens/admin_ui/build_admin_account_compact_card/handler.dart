import '../build_admin_account_desktop_row/member_identity/handler.dart';
import '../account_draft/actions.dart';
import '../build_admin_account_desktop_row/member_controls/handler.dart';
import '../account_draft/controls.dart';
import 'actions/handler.dart';
import '../native_bindings.dart';
import '../lifecycle/context.dart';

mixin AdminScreenStateAdminBuildAdminAccountCompactCardBinding
    on AdminScreenStateContext {
  @override
  Widget adminBuildAdminAccountCompactCard(AdminAccount account) =>
      executeAdminBuildAdminAccountCompactCard(account);
}

extension AdminScreenStateAdminBuildAdminAccountCompactCardBindingAction
    on AdminScreenStateContext {
  Widget executeAdminBuildAdminAccountCompactCard(AdminAccount account) {
    final draft = adminAccountDrafts[account.accountId];
    final busy = adminBusyAccountIds.contains(account.accountId);
    final sameVoiceParticipant = adminSharesVoice(account);
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: GcColors.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: GcColors.border),
      ),
      child: Material(
        color: GcColors.surface,
        child: ExpansionTile(
          key: PageStorageKey('admin-member-expansion:${account.accountId}'),
          initiallyExpanded: true,
          expansionAnimationStyle: MediaQuery.disableAnimationsOf(context)
              ? AnimationStyle.noAnimation
              : null,
          tilePadding: EdgeInsets.zero,
          childrenPadding: EdgeInsets.zero,
          leading: CircleAvatar(
            radius: 18,
            backgroundColor: adminMemberAvatarColor(account.accountId),
            child: Text(adminMemberInitials(account.displayName)),
          ),
          title: AdminMemberIdentity(
            account,
            key: ValueKey('admin-identity:${account.accountId}'),
          ),
          children: [
            Semantics(
              label: 'Роль',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ExcludeSemantics(
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: GcSpacing.x2),
                      child: Text(
                        'Роль',
                        style: Theme.of(context).textTheme.labelMedium
                            ?.copyWith(color: GcColors.muted),
                      ),
                    ),
                  ),
                  DropdownButtonFormField<String>(
                    key: ValueKey('role:${account.accountId}:${draft?.role}'),
                    initialValue: draft?.role,
                    isExpanded: true,
                    decoration: const InputDecoration(),
                    items: const [
                      DropdownMenuItem(
                        value: 'MEMBER',
                        child: Text('Участник'),
                      ),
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
                ],
              ),
            ),
            Material(
              color: GcColors.surface,
              child: SwitchListTile(
                contentPadding: EdgeInsets.zero,
                focusNode: adminAccountSwitchFocusNodes.putIfAbsent(
                  account.accountId,
                  FocusNode.new,
                ),
                title: const Text('Заблокировать'),
                subtitle: Align(
                  alignment: Alignment.centerLeft,
                  child: adminAccessBadge(account.blocked),
                ),
                value: draft?.blocked ?? account.blocked,
                onChanged: busy || draft == null
                    ? null
                    : (value) =>
                          adminEditDraft(account, () => draft.blocked = value),
              ),
            ),
            adminAccountChanges(account),
            adminSaveFeedback(account),
            renderAdminCompactActions(account, busy, sameVoiceParticipant),
          ],
        ),
      ),
    );
  }
}
