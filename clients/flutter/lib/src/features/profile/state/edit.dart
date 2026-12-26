import '../../../core/http/api_failure.dart';
import '../../session/authentication/password_policy.dart';
import 'controller.dart';

extension ProfileEditing on ProfileController {
  Future<bool> saveDisplayName(String value) async {
    if (disposed || !scope.capture().isActive) return false;
    if (value.runes.isEmpty || value.runes.length > 64) {
      error('Имя должно содержать от 1 до 64 символов.');
      changed();
      return false;
    }
    return save((active) async {
      final result = await api.updateOwnProfile(value);
      if (!active()) return;
      acceptProfile(result);
      await refreshMembers();
    });
  }

  Future<bool> updatePassword(
    String current,
    String next, {
    void Function(String)? onFailure,
  }) async {
    if (disposed || profileSaving || !scope.capture().isActive) return false;
    final report = onFailure ?? error;
    final invalid = newPasswordError(current) ?? newPasswordError(next);
    if (invalid != null) {
      report(invalid);
      changed();
      return false;
    }
    return save(
      (_) => api.changePassword(current, next),
      onFailure: (cause) => report(_passwordFailure(cause)),
    );
  }
}

String _passwordFailure(Object cause) {
  final failure = cause is ApiFailure ? cause : null;
  final delay = failure?.retryAfter?.inSeconds;
  final retry = delay != null && delay > 0
      ? 'Повторите через $delay с.'
      : 'Повторите позже.';
  return switch (failure?.status) {
    400 => 'Не удалось изменить пароль. Проверьте оба значения.',
    401 || 409 => 'Для смены пароля войдите в аккаунт заново.',
    429 => 'Слишком много попыток. $retry',
    503 => 'Сервер временно недоступен. $retry',
    _ =>
      'Смена пароля не подтверждена. Проверьте соединение и повторите попытку.',
  };
}
