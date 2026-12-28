import '../native_bindings.dart';
import 'commands.dart';

class SocialActions extends StatelessWidget {
  const SocialActions({
    super.key,
    required this.commands,
    required this.close,
    required this.message,
  });
  final ParticipantCommands commands;
  final VoidCallback close, message;
  @override
  Widget build(BuildContext context) {
    final watch = commands.watch(close);
    Widget action(String name, VoidCallback run, {bool first = false}) =>
        Semantics(
          role: SemanticsRole.menuItem,
          child: TextButton(
            autofocus: first,
            onPressed: () {
              if (commands.current) run();
            },
            child: Text(name),
          ),
        );
    return Semantics(
      role: SemanticsRole.menu,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          action('Открыть профиль', () {
            close();
            commands.openProfile();
          }, first: true),
          action('Сообщение', message),
          if (watch != null) action('Смотреть экран', watch),
        ],
      ),
    );
  }
}
