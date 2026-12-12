import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:boohtacord_desktop/src/models.dart';
import 'package:dartastic_opentelemetry/proto/opentelemetry_proto_dart.dart'
    as proto;
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

void sendReady(SocketFake socket) => socket.events.add(
  jsonEncode({'event_id': 'ready', 'kind': 'connection.ready', 'payload': {}}),
);

class SequentialApi extends RealtimeApiFake {
  final sockets = <SocketFake>[];

  @override
  Future<WebSocket> openRealtime({String? after, HttpClient? client}) {
    opens++;
    if (opens == 1) return opening.future;
    final socket = SocketFake();
    sockets.add(socket);
    return Future.value(socket);
  }

  @override
  Future<SessionUser?> currentRealtimeSession(
    Future<void> abort,
    bool Function() isCurrent,
  ) async => const SessionUser(accountId: 'qa', role: 'MEMBER');
}

List<proto.Span> flowTerminals(List<Uint8List> exports, String name) => exports
    .expand(
      (body) => proto.ExportTraceServiceRequest.fromBuffer(body).resourceSpans,
    )
    .expand((resource) => resource.scopeSpans)
    .expand((scope) => scope.spans)
    .where((span) => span.name == name)
    .where(
      (span) => span.attributes.any(
        (a) => a.key == 'app.flow.record' && a.value.stringValue == 'terminal',
      ),
    )
    .toList();

String flowField(proto.Span span, String key) => span.attributes
    .singleWhere((attribute) => attribute.key == key)
    .value
    .stringValue;

int flowIntField(proto.Span span, String key) => span.attributes
    .singleWhere((attribute) => attribute.key == key)
    .value
    .intValue
    .toInt();

void expectRecoveryAttempts(List<Uint8List> exports) {
  final recoveries = flowTerminals(exports, 'realtime.reconnect');
  expect(recoveries, hasLength(2));
  expect(recoveries.map((span) => flowField(span, 'app.flow.outcome')), [
    'failed',
    'success',
  ]);
  expect(
    recoveries.map((span) => flowField(span, 'app.flow.id')).toSet(),
    hasLength(1),
  );
  expect(recoveries.map((span) => flowIntField(span, 'app.flow.attempt')), [
    1,
    2,
  ]);
  expect(flowField(recoveries.last, 'app.realtime.trigger'), 'socket_error');
}
