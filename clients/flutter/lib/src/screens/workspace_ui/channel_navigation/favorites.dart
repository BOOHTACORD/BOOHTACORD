part of 'component.dart';

mixin _ChannelFavorites on State<WorkspaceChannelNavigation> {
  Set<String> _favoriteIds = <String>{};
  Set<String> _knownChannelIds = <String>{};
  String? _scope;
  int _generation = 0;

  String? get _accountId => widget.state.profile?.accountId;
  String get _baseUrl => widget.state.serverUrl;

  @override
  void initState() {
    super.initState();
    _knownChannelIds = _allChannelIds(widget.state.topology);
    _loadFavorites();
  }

  @override
  void didUpdateWidget(covariant WorkspaceChannelNavigation oldWidget) {
    super.didUpdateWidget(oldWidget);
    final nextScope = _accountId == null ? null : '$_accountId\u0000$_baseUrl';
    if (_scope != nextScope) {
      _favoriteIds = <String>{};
      _loadFavorites();
    }
    final currentIds = _allChannelIds(widget.state.topology);
    if (!setEquals(_knownChannelIds, currentIds)) {
      _knownChannelIds = currentIds;
      _pruneFavorites(currentIds);
    }
  }

  Future<void> _loadFavorites() async {
    final accountId = _accountId;
    final generation = ++_generation;
    if (accountId == null || accountId.isEmpty) {
      _scope = null;
      if (mounted) setState(() => _favoriteIds = <String>{});
      return;
    }

    final scope = '$accountId\u0000$_baseUrl';
    _scope = scope;
    bool isCurrent() =>
        mounted &&
        generation == _generation &&
        _scope == scope &&
        _accountId == accountId &&
        _baseUrl == widget.state.serverUrl;
    final preferences = ChannelFavoritesPreferences(
      accountId: accountId,
      baseUrl: _baseUrl,
      current: isCurrent,
    );
    final saved = await preferences.read();
    if (!isCurrent()) return;
    final available = _allChannelIds(widget.state.topology);
    final pruned = saved.intersection(available);
    setState(() => _favoriteIds = pruned);
    if (pruned.length != saved.length) await preferences.save(pruned);
  }

  Future<void> _toggleFavorite(GuildChannel channel, bool favorite) async {
    final accountId = _accountId;
    final scope = _scope;
    if (accountId == null ||
        scope == null ||
        scope != '$accountId\u0000$_baseUrl') {
      return;
    }
    setState(() {
      if (favorite) {
        _favoriteIds.add(channel.id);
      } else {
        _favoriteIds.remove(channel.id);
      }
    });
    final generation = _generation;
    bool isCurrent() =>
        mounted &&
        generation == _generation &&
        _scope == scope &&
        _accountId == accountId;
    await ChannelFavoritesPreferences(
      accountId: accountId,
      baseUrl: _baseUrl,
      current: isCurrent,
    ).save(_favoriteIds);
  }

  void _pruneFavorites(Set<String> currentIds) {
    final pruned = _favoriteIds.intersection(currentIds);
    if (pruned.length == _favoriteIds.length) return;
    setState(() => _favoriteIds = pruned);
    final accountId = _accountId;
    if (accountId == null) return;
    final generation = _generation;
    final scope = _scope;
    bool isCurrent() =>
        mounted &&
        generation == _generation &&
        _scope == scope &&
        _accountId == accountId;
    ChannelFavoritesPreferences(
      accountId: accountId,
      baseUrl: _baseUrl,
      current: isCurrent,
    ).save(pruned);
  }

  Set<String> _allChannelIds(ChannelTopology? topology) =>
      topology?.categories
          .expand((category) => category.channels)
          .map((channel) => channel.id)
          .toSet() ??
      <String>{};
}
