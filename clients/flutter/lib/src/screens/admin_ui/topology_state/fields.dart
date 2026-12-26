import '../native_bindings.dart';

enum AdminChannelTask {
  create('Создать'),
  edit('Изменить выбранный объект'),
  move('Переместить'),
  danger('Опасные действия');

  const AdminChannelTask(this.title);
  final String title;
}

mixin AdminTopologyFields {
  final adminTitleFocus = FocusNode(debugLabel: 'admin-screen-title');
  final adminCategoryName = TextEditingController();
  final adminCategoryRename = TextEditingController();
  final adminChannelName = TextEditingController();
  final adminChannelRename = TextEditingController();
  final adminChannelDescription = TextEditingController();
  String? adminCategoryId;
  final adminCollapsedTopologyCategories = <String>{};
  String? adminChannelId;
  AdminChannelTask? adminOpenTask = AdminChannelTask.create;
  AdminChannelTask? adminFeedbackTask;
  bool adminSubmittingTask = false;
  String? adminCreateCategoryId;
  String? adminMoveTargetCategoryId;
  ChannelKind adminChannelKind = ChannelKind.voice;
  late final AdminTopologyMutationController adminTopologyMutations;
  late AdminSection adminSelectedAdminSection;
}
