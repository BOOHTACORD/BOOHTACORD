import '../../native_bindings.dart';

class AdminMemberIdentity extends StatefulWidget {
  const AdminMemberIdentity(this.account, {super.key});

  final AdminAccount account;

  @override
  State<AdminMemberIdentity> createState() => _AdminMemberIdentityState();
}

class _AdminMemberIdentityState extends State<AdminMemberIdentity> {
  bool expanded = false;

  @override
  Widget build(BuildContext context) {
    final account = widget.account;
    return Semantics(
      button: true,
      expanded: expanded,
      hint: expanded
          ? 'Свернуть имя и логин'
          : 'Показать имя и логин полностью',
      child: InkWell(
        onTap: () => setState(() => expanded = !expanded),
        child: Row(
          children: [
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    account.displayName,
                    maxLines: expanded ? null : 2,
                    overflow: expanded
                        ? TextOverflow.visible
                        : TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 16,
                      height: 20 / 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  Text(
                    '@${account.login}',
                    maxLines: expanded ? null : 1,
                    overflow: expanded
                        ? TextOverflow.visible
                        : TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: GcColors.textSecondary,
                      fontSize: 12,
                    ),
                  ),
                ],
              ),
            ),
            Icon(
              expanded ? Icons.unfold_less : Icons.unfold_more,
              size: 16,
              color: GcColors.muted,
            ),
          ],
        ),
      ),
    );
  }
}
