import 'dart:io';

import 'package:dartastic_opentelemetry/dartastic_opentelemetry.dart';
import 'package:http/http.dart' as http;

import '../app_version.dart';
import 'client_telemetry.dart';
import '../features/telemetry/action_scope/session.dart';
import '../features/telemetry/action_scope/action.dart';
import '../features/telemetry/routine_request/trace.dart';

class TracingHttpClient extends http.BaseClient {
  TracingHttpClient(this.inner, [this.session]);

  final http.Client inner;
  final TelemetrySession? session;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final origin = session == null ? null : Uri.parse(session!.readOrigin());
    if (!ClientTelemetry.enabled ||
        (origin != null &&
            (request.url.origin != origin.origin ||
                !request.url.path.startsWith('${origin.path}/'))) ||
        request.url.path.endsWith('/telemetry/traces') ||
        request.url.path.endsWith('/screen-metrics')) {
      return inner.send(request);
    }
    // A callback can outlive its action or call another signed-in API.
    // Forward the operation without propagating its ambient trace in that case.
    final action = ActionScope.current;
    if (action != null &&
        (action.complete ||
            !action.session.current(action.snapshot) ||
            (session != null && !identical(session, action.session)))) {
      return inner.send(request);
    }
    _attachClientIdentity(request);
    final routine = action == null && routinePresenceRequest(request);
    final span = OTel.tracer().startSpan('api.request', kind: SpanKind.client);
    final method = request.method.toUpperCase();
    span.setStringAttribute(
      'http.request.method',
      const {
            'GET',
            'HEAD',
            'POST',
            'PUT',
            'PATCH',
            'DELETE',
            'OPTIONS',
          }.contains(method)
          ? method
          : 'OTHER',
    );
    ClientTelemetry.injectTraceHeaders(request.headers, span.spanContext);
    if (action != null) {
      action.decorate(span, 'checkpoint', 'unknown');
      request.headers.addAll(action.headers());
    }
    try {
      final response = await inner.send(request);
      if (action?.name == 'realtime.process' && response.statusCode >= 400) {
        action?.finish(
          response.statusCode == 401 || response.statusCode == 403
              ? 'rejected'
              : 'failed',
          reason: response.statusCode == 401 || response.statusCode == 403
              ? 'permission_denied'
              : 'dependency',
        );
      }
      if (routine && response.statusCode < 400) omitSuccessfulPolling(span);
      span.setIntAttribute('http.response.status_code', response.statusCode);
      if (response.statusCode >= 500 ||
          (routine && response.statusCode >= 400)) {
        span.setStatus(SpanStatusCode.Error);
      }
      return response;
    } catch (_) {
      if (action?.name == 'realtime.process') {
        action?.finish('failed', reason: 'network');
      }
      span.setStatus(SpanStatusCode.Error);
      rethrow;
    } finally {
      span.end();
    }
  }

  void _attachClientIdentity(http.BaseRequest request) {
    final owner = session;
    if (owner == null) return;
    request.headers.remove('x-client-platform');
    request.headers.remove('x-client-version');
    final snapshot = owner.snapshot();
    final platform = Platform.operatingSystem;
    if (!owner.current(snapshot) ||
        snapshot.binding == null ||
        !const {'android', 'ios', 'windows', 'macos'}.contains(platform)) {
      return;
    }
    request.headers.addAll({
      'x-telemetry-session': snapshot.binding!,
      'x-client-platform': platform,
      'x-client-version': appVersionName,
    });
  }

  @override
  void close() => inner.close();
}
