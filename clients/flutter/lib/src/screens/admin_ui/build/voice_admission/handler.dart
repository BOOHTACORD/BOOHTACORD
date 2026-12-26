import '../channel_command.dart';
import '../../native_bindings.dart';
import '../../lifecycle/context.dart';

extension RenderAdminVoiceAdmissionAction on AdminScreenStateContext {
  List<Widget> renderAdminVoiceAdmission(GuildChannel channel) => [
    Align(
      alignment: Alignment.centerLeft,
      child: OutlinedButton(
        onPressed: channel.admissionClosed
            ? null
            : channelCommand(() => adminCloseVoiceAdmission([channel])),
        child: Text(
          channel.admissionClosed ? 'Вход уже закрыт' : 'Закрыть вход',
        ),
      ),
    ),
  ];
}
