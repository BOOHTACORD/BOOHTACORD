import 'package:shared_preferences/shared_preferences.dart';

import '../http/api_failure.dart';

class ServerStorageFailure extends ApiFailure {
  const ServerStorageFailure()
    : super(
        'Не удалось сохранить адрес сервера. Повторите попытку.',
        code: 'SERVER_ADDRESS_STORAGE',
      );
}

String normalizeServerUrl(String value) {
  var normalized = value.trim();
  final uri = Uri.tryParse(normalized);
  if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) {
    throw const ApiFailure(
      'Укажите HTTPS-адрес сервера, например https://guild.example.com.',
      code: 'INVALID_SERVER_ADDRESS',
    );
  }
  if (normalized.endsWith('/')) {
    normalized = normalized.substring(0, normalized.length - 1);
  }
  if (!normalized.endsWith('/api/v1')) normalized = '$normalized/api/v1';
  return normalized;
}

const _key = 'server_url';

// SharedPreferences changes its process-wide cache before the platform write.
// If even the readback fails, no SessionStore may restore that cached value.
SharedPreferences? _unverified;

Future<String?> readServerUrl() async {
  final prefs = await SharedPreferences.getInstance();
  if (identical(prefs, _unverified)) {
    await prefs.reload();
    _unverified = null;
  }
  return prefs.getString(_key);
}

Future<void> saveServerUrl(String previous, String next) async {
  final prefs = await SharedPreferences.getInstance();
  try {
    if (await prefs.setString(_key, next)) {
      _unverified = null;
      return;
    }
  } catch (_) {
    // The platform may have committed the change before reporting an error.
  }
  _unverified = prefs;
  await prefs.reload();
  _unverified = null;
  if (previous == next || prefs.getString(_key) != next) {
    throw const ServerStorageFailure();
  }
}
