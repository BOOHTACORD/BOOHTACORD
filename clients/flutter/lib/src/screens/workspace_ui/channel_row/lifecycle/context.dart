import '../../native_bindings.dart';

import 'widget.dart';

class ChannelRowFocus extends FocusNode {}

abstract class WorkspaceChannelRowStateContext
    extends State<WorkspaceChannelRow> {
  final channelFocus = ChannelRowFocus();
  bool channelMenuOpen = false;

  @override
  void dispose() {
    channelFocus.dispose();
    super.dispose();
  }

  bool workspaceHovered = false;
  bool workspaceFocused = false;
  bool get workspaceShowObjectMenu;
  void workspaceMutateView(VoidCallback action) => setState(action);
}
