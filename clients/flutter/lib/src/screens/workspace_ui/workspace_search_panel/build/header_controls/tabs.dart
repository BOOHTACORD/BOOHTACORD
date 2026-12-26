import '../../../native_bindings.dart';
import '../../../../../features/workspace/search/session.dart';

part 'tab_keys.dart';

class SearchTabs extends StatefulWidget {
  const SearchTabs({
    super.key,
    required this.mode,
    required this.pins,
    required this.select,
    required this.close,
  });
  final SearchMode mode;
  final bool pins;
  final ValueChanged<SearchMode> select;
  final VoidCallback close;
  @override
  State<SearchTabs> createState() => _Tabs();
}

class _Tabs extends State<SearchTabs> {
  final nodes = {
    for (final m in SearchMode.values)
      m: FocusNode(debugLabel: 'search-tab-${m.name}'),
  };
  final scroll = ScrollController();
  @override
  void dispose() {
    for (final node in nodes.values) {
      node.dispose();
    }
    scroll.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    reveal(widget.mode);
  }

  @override
  Widget build(BuildContext context) => Column(
    key: const ValueKey('workspace-search-header'),
    children: [
      Row(
        children: [
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(left: 14),
              child: Text(
                widget.mode == SearchMode.messages
                    ? 'Поиск сообщений'
                    : widget.mode.label,
                style: Theme.of(context).textTheme.titleSmall,
              ),
            ),
          ),
          IconButton(
            tooltip: 'Закрыть поиск',
            onPressed: widget.close,
            icon: const Icon(Icons.close),
          ),
        ],
      ),
      Focus(
        canRequestFocus: false,
        onKeyEvent: navigate,
        child: Scrollbar(
          controller: scroll,
          thumbVisibility: true,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            controller: scroll,
            padding: const EdgeInsets.fromLTRB(6, 0, 6, 9),
            child: Row(children: [for (final m in nodes.keys) tab(m)]),
          ),
        ),
      ),
      if (!widget.pins)
        const Padding(
          padding: EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: Text(
            'Доступно в текстовом канале',
            semanticsLabel: 'Закреплённые. Доступно в текстовом канале',
            style: TextStyle(fontSize: 12, color: GcColors.muted),
          ),
        ),
    ],
  );
}
