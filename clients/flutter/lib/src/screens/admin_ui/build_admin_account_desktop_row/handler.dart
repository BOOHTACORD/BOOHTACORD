import '../account_draft/controls.dart';
import 'member_identity/handler.dart';
import 'member_controls/handler.dart';
import '../native_bindings.dart';
import '../lifecycle/context.dart';

mixin AdminScreenStateAdminBuildAdminAccountDesktopRowBinding
    on AdminScreenStateContext {
  @override
  Widget adminBuildAdminAccountDesktopRow(AdminAccount account) =>
      executeAdminBuildAdminAccountDesktopRow(account);
}

extension AdminScreenStateAdminBuildAdminAccountDesktopRowBindingAction
    on AdminScreenStateContext {
  Widget executeAdminBuildAdminAccountDesktopRow(AdminAccount account) {
    final draft = adminAccountDrafts[account.accountId];
    final busy = adminBusyAccountIds.contains(account.accountId);
    final sameVoiceParticipant = adminSharesVoice(account);
    final avatarColor = adminMemberAvatarColor(account.accountId);
    final initials = adminMemberInitials(account.displayName);
    return Container(
      key: ValueKey('admin-member-row:${account.accountId}'),
      constraints: const BoxConstraints(minHeight: 72),
      margin: const EdgeInsets.only(bottom: 1),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: const BoxDecoration(
        border: Border(bottom: BorderSide(color: GcColors.borderSubtle)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              CircleAvatar(
                radius: 20,
                backgroundColor: avatarColor,
                child: Text(
                  initials,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: AdminMemberIdentity(
                  account,
                  key: ValueKey('admin-identity:${account.accountId}'),
                ),
              ),
              const SizedBox(width: 12),
              ...renderAdminMemberControls(
                account,
                draft,
                busy,
                sameVoiceParticipant,
              ),
            ],
          ),
          adminAccountChanges(account),
          adminSaveFeedback(account),
        ],
      ),
    );
  }
}
