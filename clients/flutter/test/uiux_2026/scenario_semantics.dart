part of 'capture_support.dart';

// Public vocabulary only. Never copy text-field values, hints, arbitrary labels,
// identifiers, input payloads or diagnostic text into the package.
const _labels = {
  'Создать',
  'Отмена',
  'Архивировать',
  'Закрыть',
  'Архивировать…',
  'Закрыть…',
  'Действия с объектом',
  'Гильдия',
  'Участники',
  'Роли',
  'Каналы',
  'Аудит',
  'Медиа',
  'Готовность',
  'Обновить',
  'Активен',
  'Применить',
  'Не сохранено',
  'Сервисы готовы',
  'Дерево каналов',
  'Проверяем…',
  'Заблокировать',
};

List<Map<String, Object?>> _tree(WidgetTester tester) {
  final tree = <Map<String, Object?>>[];
  void visit(SemanticsNode node, int parent) {
    final data = node.getSemanticsData();
    final index = tree.length;
    tree.add({
      'parent': parent,
      'label': _labels.contains(data.label) ? data.label : null,
      'role': data.role.name,
      'tap': data.hasAction(ui.SemanticsAction.tap),
      'focused': data.flagsCollection.isFocused == ui.Tristate.isTrue,
      'enabled': data.flagsCollection.isEnabled == ui.Tristate.isTrue,
      'button': data.flagsCollection.isButton,
    });
    node.visitChildren((child) {
      visit(child, index);
      return true;
    });
  }

  visit(
    tester.binding.renderViews.single.owner!.semanticsOwner!.rootSemanticsNode!,
    -1,
  );
  return tree;
}
