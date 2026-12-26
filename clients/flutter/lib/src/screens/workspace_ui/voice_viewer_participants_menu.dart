import 'dart:math' as math;

import 'native_bindings.dart';
import 'voice_participant_room/component.dart';

class VoiceViewerParticipantsMenu extends StatefulWidget {
  const VoiceViewerParticipantsMenu({
    super.key,
    required this.state,
    this.showingLocalScreen = false,
    this.onScreenSelected,
  });

  final AppState state;
  final bool showingLocalScreen;
  final ValueChanged<String?>? onScreenSelected;

  @override
  State<VoiceViewerParticipantsMenu> createState() =>
      _VoiceViewerParticipantsMenuState();
}

class _VoiceViewerParticipantsMenuState
    extends State<VoiceViewerParticipantsMenu> {
  final _controller = MenuController();
  final _trigger = FocusNode();

  @override
  void dispose() {
    _trigger.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = widget.state;
    final size = MediaQuery.sizeOf(context);
    final width = math.min(voiceRosterWidth, math.max(120.0, size.width - 24));
    final height = math.min(480.0, math.max(140.0, size.height - 128));
    return ListenableBuilder(
      listenable: Listenable.merge([state, ?state.room]),
      builder: (context, _) {
        final room = state.room;
        final people =
            room?.remoteParticipants.values.toList() ??
            const <RemoteParticipant>[];
        final watchers = widget.showingLocalScreen
            ? state.voice.ownerScreenViewerAccountIds
            : state.voice.screenViewerAccountIds;
        return MenuAnchor(
          controller: _controller,
          childFocusNode: _trigger,
          onClose: _trigger.requestFocus,
          style: const MenuStyle(
            padding: WidgetStatePropertyAll(EdgeInsets.zero),
            backgroundColor: WidgetStatePropertyAll(GcColors.sidebar),
          ),
          menuChildren: [
            SizedBox(
              width: width,
              height: height,
              child: Column(
                children: [
                  Row(
                    children: [
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Text(
                          'Участники',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      IconButton(
                        autofocus: true,
                        tooltip: 'Закрыть панель участников',
                        onPressed: _controller.close,
                        icon: const Icon(Icons.close),
                      ),
                    ],
                  ),
                  Expanded(
                    child: WorkspaceVoiceParticipantRoom(
                      compact: true,
                      state: state,
                      room: room,
                      participants: people,
                      screens: people
                          .where(
                            (p) =>
                                firstDiscoverableRemoteScreenPublication(p) !=
                                null,
                          )
                          .toList(),
                      showingLocalScreen: widget.showingLocalScreen,
                      onScreenSelected: widget.onScreenSelected == null
                          ? null
                          : (identity) {
                              _controller.close();
                              widget.onScreenSelected!(identity);
                            },
                    ),
                  ),
                ],
              ),
            ),
          ],
          builder: (context, controller, child) => SizedBox(
            width: math.min(width, 260),
            height: 44,
            child: Tooltip(
              message: 'Участники трансляции',
              child: OutlinedButton.icon(
                focusNode: _trigger,
                onPressed: controller.isOpen
                    ? controller.close
                    : controller.open,
                style: OutlinedButton.styleFrom(
                  alignment: Alignment.centerLeft,
                  backgroundColor: GcColors.sidebar.withValues(alpha: .94),
                  foregroundColor: GcColors.text,
                  side: BorderSide(
                    color: controller.isOpen
                        ? GcColors.accent
                        : GcColors.border,
                  ),
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
                icon: const Icon(Icons.people_outline, size: 16),
                label: Text(
                  'Участники · ${people.length + 1} · Зрители · ${watchers.length}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
