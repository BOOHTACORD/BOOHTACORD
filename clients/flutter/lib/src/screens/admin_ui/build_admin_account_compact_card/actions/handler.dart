import '../../account_draft/controls.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';
import '../../voice_timeout/handler.dart';

extension AdminCompactActions on AdminScreenStateContext {
  Widget renderAdminCompactActions(
    AdminAccount account,
    bool busy,
    bool sameVoiceParticipant,
  ) => Wrap(
    spacing: 8,
    children: [
      adminApplyAccountButton(account),
      adminResetPasswordButton(account),
      OutlinedButton(
        key: ValueKey('voice-timeout-account:${account.accountId}'),
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(44, 44),
          visualDensity: VisualDensity.standard,
        ),
        onPressed: busy ? null : () => adminOpenVoiceTimeout(account),
        child: const Text('Голосовой тайм-аут'),
      ),
      if (sameVoiceParticipant &&
          account.accountId != widget.state.user?.accountId)
        OutlinedButton(
          onPressed: busy ? null : () => adminKickVoiceParticipant(account),
          child: const Text('Отключить от голоса'),
        ),
    ],
  );
}
