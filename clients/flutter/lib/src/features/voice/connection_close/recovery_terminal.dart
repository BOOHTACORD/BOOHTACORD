import '../../../core/http/api_failure.dart';

String? recoveryAdmissionTerminalReason(Object? failure) {
  if (failure is! ApiFailure) return null;
  return switch (failure.status) {
    401 || 403 => 'access',
    404 => 'channel',
    409 => 'conflict',
    _ => null,
  };
}
