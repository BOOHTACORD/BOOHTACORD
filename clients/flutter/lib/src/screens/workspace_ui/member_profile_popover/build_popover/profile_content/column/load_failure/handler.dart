import 'package:boohtacord_desktop/src/widgets/profile_load_failure.dart';

import '../../../../lifecycle/context.dart';

extension MemberProfilePopoverLoadFailureRenderer
    on WorkspaceMemberProfilePopoverStateContext {
  ProfileLoadFailure renderMemberProfilePopoverLoadFailure() =>
      ProfileLoadFailure(
        message: workspaceError!,
        retry: workspaceLoad,
        compact: true,
      );
}
