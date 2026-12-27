import 'package:flutter/foundation.dart';

import '../../../core/session/scope.dart';
import '../../admin/shell/types.dart';
import '../../../guild_presence_state.dart';
import '../../../models.dart';
import '../../../services/api_client.dart';
import '../../direct/conversations/support_contact.dart';
import 'effects.dart';
import 'types.dart';
import '../search/session.dart';
import '../navigation/panel_exit.dart';
import '../navigation/density/owner.dart';
export 'effects.dart';
export 'types.dart';
export '../navigation/controller.dart';
export '../load_members/controller.dart';
export '../load_topology/controller.dart';
export '../load_directs/controller.dart';
export '../support/open.dart';
export '../support/consent.dart';
export '../search/navigation.dart';
export '../search/context.dart';
export '../search/resolve.dart';

class WorkspaceController extends ChangeNotifier {
  WorkspaceController(this.api, this.scope, {required this.effects});
  final ApiClient api;
  final SessionScope scope;
  final WorkspaceEffects effects;
  final panelExit = PanelExit();
  final density = NavigationDensityOwner();
  bool disposed = false;
  ChannelTopology? topology;
  List<GuildMember> members = const [];
  final GuildPresenceState guildPresence = GuildPresenceState();
  bool membersLoading = false;
  String? membersError;
  List<DirectConversation> directMessages = const [];
  SupportContact supportContact = const SupportContact();
  bool supportOpening = false, supportChanged = false;
  bool supportConsenting = false;
  String? supportNotice;
  int supportSequence = 0, directNavigationSequence = 0;
  bool isSupportConversation(DirectConversation value) =>
      supportContact.matches(value.participantId);
  String directDisplayName(DirectConversation value) =>
      isSupportConversation(value) ? 'Поддержка' : value.displayName;
  List<DirectCandidate> directMessageCandidates = const [];
  int selectionRevision = 0;
  DirectConversation? _selectedDirectMessage;
  GuildChannel? _selectedChannel;
  DirectConversation? get selectedDirectMessage => _selectedDirectMessage;
  set selectedDirectMessage(DirectConversation? value) {
    if (_selectedDirectMessage?.id != value?.id) selectionRevision++;
    _selectedDirectMessage = value;
  }

  GuildChannel? get selectedChannel => _selectedChannel;
  set selectedChannel(GuildChannel? value) {
    if (_selectedChannel?.id != value?.id) selectionRevision++;
    _selectedChannel = value;
  }

  NavigationSection navigationSection = NavigationSection.channels;
  WorkspacePanel workspacePanel = WorkspacePanel.none;
  AdminSection adminSection = AdminSection.members;
  ProfileSection profileSection = ProfileSection.profile;
  bool lastSettingsAudio = false;
  Object settingsSession = Object();
  SearchMessage? searchContextMessage;
  String searchContextHeading = 'Контекст найденного сообщения';
  List<ChatMessage> searchContextTextMessages = const [];
  List<DirectChatMessage> searchContextDirectMessages = const [];
  bool loadingSearchContext = false;
  String? searchContextError;
  GuildChannel? searchOriginChannel;
  DirectConversation? searchOriginDirectMessage;
  bool restoreSearchLauncherFocus = true;
  int searchContextSequence = 0;
  int searchSessionEpoch = 0;
  final Map<String, WorkspaceSearchSession> searchSessions = {};
  bool searchPinsRequested = false;

  bool accepts(SessionTicket ticket) => !disposed && ticket.isActive;
  void changed() {
    if (!disposed) notifyListeners();
  }

  void clear() {
    cancelOperations();
    restoreSearchLauncherFocus = true;
    topology = null;
    members = const [];
    membersLoading = false;
    membersError = null;
    guildPresence.invalidate();
    directMessages = const [];
    supportContact = const SupportContact();
    supportChanged = false;
    supportNotice = null;
    directMessageCandidates = const [];
    selectedDirectMessage = null;
    selectedChannel = null;
    navigationSection = NavigationSection.channels;
    workspacePanel = WorkspacePanel.none;
    adminSection = AdminSection.members;
    profileSection = ProfileSection.profile;
    lastSettingsAudio = false;
    settingsSession = Object();
    density.clear();
    searchContextMessage = null;
    searchContextHeading = 'Контекст найденного сообщения';
    searchContextTextMessages = const [];
    searchContextDirectMessages = const [];
    loadingSearchContext = false;
    searchContextError = null;
    searchOriginChannel = null;
    searchOriginDirectMessage = null;
    searchSessionEpoch++;
    searchSessions.clear();
    searchPinsRequested = false;
  }

  void cancelOperations() {
    supportSequence++;
    directNavigationSequence++;
    supportOpening = false;
    supportConsenting = false;
    searchContextSequence++;
    membersLoading = false;
    loadingSearchContext = false;
  }

  @override
  void dispose() {
    disposed = true;
    clear();
    density.dispose();
    super.dispose();
  }
}
