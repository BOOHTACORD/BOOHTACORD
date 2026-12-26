import 'package:flutter/material.dart';

import '../../../../theme.dart';
import '../../../../design/action_button.dart';
import '../panel.dart';

extension AdminMembersHeading on AdminMembersPanel {
  Widget renderMembersHeading(BuildContext context) {
    final title = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Участники $accountsCount',
          key: const ValueKey('admin-members-section-title'),
          style: const TextStyle(
            fontSize: 20,
            height: 28 / 20,
            fontWeight: FontWeight.w600,
          ),
        ),
        const Text(
          'Роли и доступ к этой гильдии',
          style: TextStyle(color: GcColors.textSecondary, fontSize: 12),
        ),
      ],
    );
    final refresh = ActionButton(
      variant: ActionButtonVariant.secondary,
      onPressed: onRefresh,
      loading: loading,
      loadingLabel: 'Обновляем список участников…',
      icon: Icons.refresh,
      label: 'Обновить',
    );
    return Padding(
      padding: headerPadding,
      child: MediaQuery.textScalerOf(context).scale(14) > 21
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [title, refresh],
            )
          : Row(
              children: [
                Expanded(child: title),
                refresh,
              ],
            ),
    );
  }
}
