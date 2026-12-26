enum SearchMode {
  messages('Сообщения'),
  navigation('Каналы и люди'),
  pins('Закреплённые');

  const SearchMode(this.label);
  final String label;
}

class WorkspaceSearchSession {
  const WorkspaceSearchSession({
    this.mode = SearchMode.messages,
    this.navigationQuery = '',
    required this.query,
    required this.scope,
    required this.scrollOffset,
    required this.shouldSearch,
  });

  final SearchMode mode;
  final String navigationQuery;
  final String query;
  final String scope;
  final double scrollOffset;
  final bool shouldSearch;
}
