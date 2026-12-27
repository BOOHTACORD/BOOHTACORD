import '../../../features/workspace/navigation/density/owner.dart';
import '../native_bindings.dart';

NavigationDensityOwner navigationDensity(AppState state) {
  final owner = state.workspace.density;
  unawaited(
    owner.bind(
      state.user?.accountId ?? state.profile?.accountId,
      state.serverUrl,
    ),
  );
  return owner;
}

class NavigationDensityPreference extends StatelessWidget {
  const NavigationDensityPreference({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final owner = navigationDensity(state);
    return ListenableBuilder(
      listenable: owner,
      builder: (context, _) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Интерфейс',
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          const Text('Плотность навигации'),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (final density in NavigationDensity.values)
                ChoiceChip(
                  label: Text(
                    density == NavigationDensity.compact
                        ? 'Компактная'
                        : 'Обычная',
                  ),
                  selected: owner.value == density,
                  onSelected: (_) => owner.choose(density),
                ),
            ],
          ),
          if (owner.memoryOnly)
            Semantics(
              liveRegion: true,
              child: const Text(
                'Не удалось сохранить выбор. Он действует до конца сеанса.',
              ),
            ),
        ],
      ),
    );
  }
}
