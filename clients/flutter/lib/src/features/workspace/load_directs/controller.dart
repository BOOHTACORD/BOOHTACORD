import '../../../models.dart';
import '../../direct/conversations/support_contact.dart';
import '../lifecycle/controller.dart';
import '../search/access.dart';

final _realtimeLoads = Expando<int>();

extension WorkspaceDirects on WorkspaceController {
  Future<void> refreshDirectMessages({bool strict = false}) async {
    await _refreshDirects(strict: strict);
  }

  Future<bool> refreshDirectsForOpen(bool Function() current) =>
      _refreshDirects(stillSelected: current);

  Future<bool> _refreshDirects({
    bool strict = false,
    bool Function()? stillSelected,
  }) async {
    final sequence = ++directNavigationSequence;
    _realtimeLoads[this] = strict ? sequence : null;
    final owner = api.transport.session.telemetry.snapshot();
    final ticket = scope.capture();
    bool current() =>
        accepts(ticket) &&
        sequence == directNavigationSequence &&
        (stillSelected?.call() ?? true);
    if (!current()) return false;
    try {
      final result = await api.directMessages();
      if (!current()) return false;
      if (!api.transport.session.telemetry.current(owner)) {
        supportContact = const SupportContact(state: 'unavailable');
        changed();
        return false;
      }
      final contact = result is DirectNavigation
          ? result.support
          : const SupportContact();
      if (supportContact.accountId != null &&
          contact.available &&
          supportContact.accountId != contact.accountId) {
        supportChanged = true;
      }
      supportContact = contact;
      final removed = reconcileSearchDirects(result);
      directMessages = result;
      if (removed) {
        changed();
        if (!current()) return false;
      }
      if (navigationSection == NavigationSection.directMessages) {
        final candidates = await api.directMessageCandidates();
        if (!current() || !api.transport.session.telemetry.current(owner)) {
          return false;
        }
        directMessageCandidates = candidates;
      }
    } catch (cause) {
      if (!current()) return false;
      if (strict) rethrow;
      supportContact = supportContact.unavailable;
      effects.error(effects.message(cause));
      changed();
      return false;
    } finally {
      if (_realtimeLoads[this] == sequence) _realtimeLoads[this] = null;
    }
    if (!current()) return false;
    changed();
    return true;
  }

  void invalidateRealtimeDirects() {
    if (_realtimeLoads[this] == directNavigationSequence) {
      directNavigationSequence++;
    }
    _realtimeLoads[this] = null;
  }

  Future<void> createDirectConversation(DirectCandidate candidate) async {
    final ticket = scope.capture();
    if (!accepts(ticket)) return;
    if (workspacePanel == WorkspacePanel.profile ||
        workspacePanel == WorkspacePanel.admin) {
      // Consent was given for this editor only. A late reply must not replace a new draft.
      toggleWorkspacePanel(WorkspacePanel.none);
    }
    final current = beginDirectOpen();
    try {
      final id = await api.openDirectMessage(candidate.id);
      if (!current()) return;
      if (!await refreshDirectsForOpen(current) || !current()) return;
      final conversation = directMessages
          .where(
            (value) => value.id == id && value.participantId == candidate.id,
          )
          .firstOrNull;
      if (conversation == null) {
        effects.error('Не удалось открыть диалог. Повторите попытку.');
        changed();
        return;
      }
      await openDirectConversation(conversation);
    } catch (cause) {
      if (current()) {
        effects.error(effects.message(cause));
        changed();
      }
    }
  }
}
