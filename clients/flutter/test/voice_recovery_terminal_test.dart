import 'package:boohtacord_desktop/src/core/http/api_failure.dart';
import 'package:boohtacord_desktop/src/features/voice/connection_close/recovery_terminal.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('classifies terminal admission failures without making transient errors terminal', () {
    expect(
      recoveryAdmissionTerminalReason(const ApiFailure('denied', status: 401)),
      'access',
    );
    expect(
      recoveryAdmissionTerminalReason(const ApiFailure('denied', status: 403)),
      'access',
    );
    expect(
      recoveryAdmissionTerminalReason(const ApiFailure('gone', status: 404)),
      'channel',
    );
    expect(
      recoveryAdmissionTerminalReason(const ApiFailure('busy', status: 409)),
      'conflict',
    );
    expect(
      recoveryAdmissionTerminalReason(
        const ApiFailure('unavailable', status: 503),
      ),
      isNull,
    );
    expect(recoveryAdmissionTerminalReason(StateError('offline')), isNull);
  });
}
