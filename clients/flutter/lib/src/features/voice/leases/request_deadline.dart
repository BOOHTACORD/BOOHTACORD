import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../../core/http/transport.dart';

Future<dynamic> voiceLeaseRequest(
  ApiTransport transport,
  String method,
  String path,
  Duration timeout, {
  Object? body,
  Map<String, String>? extraHeaders,
  bool requireRecoveryCancellation = false,
}) async {
  if (timeout <= Duration.zero) throw ArgumentError.value(timeout, 'timeout');
  final abort = Completer<void>();
  final timer = Timer(timeout, abort.complete);
  Never expired() =>
      throw TimeoutException('Voice lease HTTP deadline', timeout);
  Future<dynamic> send() async {
    final headers = await transport.headers(jsonBody: body != null);
    if (abort.isCompleted) expired();
    final request = http.AbortableRequest(
      method,
      transport.uri(path),
      abortTrigger: abort.future,
    )..headers.addAll(headers);
    if (extraHeaders != null) request.headers.addAll(extraHeaders);
    if (body != null) request.body = jsonEncode(body);
    final response = await http.Response.fromStream(
      await transport.client.send(request),
    );
    if (abort.isCompleted) expired();
    final checked = await transport.checked(response);
    if (requireRecoveryCancellation &&
        !response.headers.entries.any(
          (entry) =>
              entry.key.toLowerCase() == 'x-voice-recovery-cancelled' &&
              entry.value == '1',
        )) {
      throw UnsupportedError('Voice recovery cancellation is unavailable');
    }
    return checked;
  }

  try {
    return await Future.any<dynamic>([
      send(),
      abort.future.then<dynamic>((_) => expired()),
    ]);
  } on http.RequestAbortedException {
    if (abort.isCompleted) expired();
    rethrow;
  } finally {
    timer.cancel();
  }
}
