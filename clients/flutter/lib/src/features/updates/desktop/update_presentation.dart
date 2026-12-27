import '../controller.dart';
import '../model.dart';
import 'coordinator.dart';

/// Read-only projection. The controller owns checks, the coordinator owns
/// the frozen package and all operations on it.
class UpdatePresentation {
  UpdatePresentation(this.updates);
  final UpdateController updates;

  DesktopUpdateCoordinator? get desktop => updates.desktop;
  DesktopUpdatePhase get phase => desktop?.phase ?? DesktopUpdatePhase.idle;
  bool get checking => updates.status == UpdateCheckStatus.checking;
  bool get checkFailed =>
      updates.status == UpdateCheckStatus.error || updates.stale;
  bool get canOffer =>
      !checking &&
      !checkFailed &&
      updates.result == UpdateResult.updateAvailable &&
      updates.lastSuccessfulCheckAt != null &&
      updates.policy?.target != null;

  String get offerLabel {
    final target = updates.policy?.target;
    if (target?.actionKind == 'open_store') return 'Открыть магазин';
    return desktop != null && target?.installArtifact != null
        ? 'Обновить'
        : 'Скачать обновление';
  }

  String get installed {
    final local = updates.identity.local;
    final version = local.installedVersion ?? local.version;
    return version == null || version.isEmpty
        ? 'Установленная версия неизвестна'
        : 'Установлена версия $version';
  }

  String get comparison {
    final label = switch (updates.result) {
      UpdateResult.upToDate => 'Установлена актуальная версия',
      UpdateResult.currentAhead => 'Эта сборка новее опубликованной',
      UpdateResult.noPublishedTarget =>
        'В этом канале нет опубликованной версии',
      UpdateResult.unsupportedEnvironment =>
        'Обновление не поддерживает эту ОС или архитектуру',
      UpdateResult.identityConflict =>
        'Данные сборки и установленного приложения различаются',
      UpdateResult.identityUnknown => 'Не удалось определить сборку приложения',
      UpdateResult.updateAvailable => 'Доступно обновление',
      UpdateResult.checkUnavailable => 'Не удалось сравнить версии',
      null => 'Ещё не проверено',
    };
    if (updates.result == UpdateResult.upToDate &&
        updates.lastSuccessfulCheckAt == null) {
      return 'Ещё не проверено';
    }
    final version = updates.policy?.target?.version;
    return updates.result == UpdateResult.updateAvailable && version != null
        ? '$label $version'
        : label;
  }

  String get stage => switch (phase) {
    DesktopUpdatePhase.idle when checking => 'Проверяем обновления…',
    DesktopUpdatePhase.idle when checkFailed =>
      'Не удалось проверить обновления',
    DesktopUpdatePhase.idle => comparison,
    DesktopUpdatePhase.available => 'Подготовка обновления приостановлена',
    DesktopUpdatePhase.downloading => 'Скачиваем обновление в фоне',
    DesktopUpdatePhase.verifying => 'Проверяем подпись и пакет',
    DesktopUpdatePhase.staging => 'Готовим обновление',
    DesktopUpdatePhase.readyToRestart =>
      desktop?.artifact == null
          ? 'Обновление готово к перезапуску'
          : 'Версия ${desktop!.artifact!.version} готова к перезапуску',
    DesktopUpdatePhase.applying => 'Сохраняем состояние и завершаем работу',
    DesktopUpdatePhase.restarting => 'Перезапускаем приложение',
    DesktopUpdatePhase.completed => 'Новая версия запущена. Подключение к голосу и демонстрацию экрана при необходимости включите заново.',
    DesktopUpdatePhase.rolledBack => 'Предыдущая рабочая версия восстановлена',
    DesktopUpdatePhase.failed => _failureText,
  };

  bool get needsInstaller =>
      phase == DesktopUpdatePhase.failed &&
      const {
        'installation_location',
        'manual_recovery',
        'native_apply',
        'apply',
        'recovery_identity',
        'bootstrap_identity',
      }.contains(desktop?.failure);

  String get _failureText => switch (desktop?.failure) {
    'installation_location' =>
      updates.identity.selector.platform == 'macos'
          ? 'Перенесите BOOHTACORD в папку «Программы», доступную вашему пользователю, и запустите его оттуда.'
          : 'Один раз установите BOOHTACORD через Setup в профиль пользователя. После этого обновления будут доступны внутри приложения.',
    'disk_space' => 'Недостаточно свободного места для обновления.',
    'manual_recovery' => 'Автоматическое восстановление не удалось. Установите рабочую версию из официальных выпусков.',
    _ when needsInstaller => 'Не удалось завершить обновление. Повторите попытку или установите рабочую версию из официальных выпусков.',
    _ => 'Не удалось подготовить обновление. Текущая версия сохранена.',
  };

  DateTime? get checked =>
      updates.result == null ? null : updates.lastSuccessfulCheckAt;
}
