import '../../native_bindings.dart';
import '../../../../features/workspace/search/session.dart';

import 'widget.dart';

abstract class WorkspaceWorkspaceSearchPanelStateContext
    extends State<WorkspaceWorkspaceSearchPanel> {
  late final TextEditingController workspaceQuery;
  late final ScrollController workspaceScroll;
  String? workspaceSearchSessionKey;
  int workspaceSearchSessionEpoch = 0;
  late final _ticket = state.session.scope.capture();
  late final _account = state.user?.accountId;
  bool get sessionActive =>
      _ticket.isActive &&
      state.user?.accountId == _account &&
      workspaceSearchSessionEpoch == state.workspace.searchSessionEpoch;
  bool acceptsSearch(int sequence) =>
      mounted && sessionActive && sequence == workspaceSequence;
  double workspaceRestoreScrollOffset = 0;
  double workspaceLastScrollOffset = 0;
  String workspaceScope = 'all';
  String workspaceActiveQuery = '';
  String? workspaceNextCursor;
  String? workspaceError;
  bool workspaceLoading = false;
  bool workspaceSearched = false;
  SearchMode mode = SearchMode.messages;
  String navigationQuery = '';
  final visited = <SearchMode>{};
  String? get pinsChannel {
    final current = workspaceCurrentConversation();
    if (current == null || current.direct) return null;
    final categories = state.topology?.categories;
    if (categories == null ||
        !categories
            .expand((c) => c.channels)
            .any((c) => c.id == current.id && c.kind == ChannelKind.text)) {
      return null;
    }
    return current.id;
  }

  void selectSearchMode(SearchMode next) {
    if (next == SearchMode.pins && pinsChannel == null) return;
    workspaceMutateView(() => mode = next);
    workspaceSaveSearchSession();
  }

  int workspaceSequence = 0;
  List<SearchMessage> workspaceResults = const [];
  void workspaceQueryChanged();
  bool get workspaceCanLoadMore;
  bool get workspaceCanSubmit;
  AppState get state;
  ({String id, String label, bool direct})? workspaceCurrentConversation();
  void workspaceReset();
  Future<void> workspaceSearch({String? before});
  String workspaceConversationLabel(SearchMessage message);
  void workspaceMutateView(VoidCallback action) => setState(action);

  void workspaceSaveSearchSession() {
    final sessionKey = workspaceSearchSessionKey;
    if (sessionKey == null || !sessionActive) {
      return;
    }
    final query = workspaceQuery.text;
    final normalizedQuery = query.trim();
    final shouldSearch =
        normalizedQuery.isNotEmpty &&
        (workspaceLoading ||
            (workspaceSearched && workspaceActiveQuery == normalizedQuery));
    state.workspace.searchSessions[sessionKey] = WorkspaceSearchSession(
      mode: mode,
      navigationQuery: navigationQuery,
      query: query,
      scope: workspaceScope,
      scrollOffset: shouldSearch ? workspaceLastScrollOffset : 0,
      shouldSearch: shouldSearch,
    );
  }
}
