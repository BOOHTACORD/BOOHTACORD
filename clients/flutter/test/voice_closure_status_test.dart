import 'dart:async';
import 'dart:convert';

import 'package:boohtacord_desktop/src/features/admin/topology/mutation_controller.dart';
import 'package:boohtacord_desktop/src/models.dart';
import 'package:boohtacord_desktop/src/services/api_client.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

const room = GuildChannel(
  id: 'room',
  name: 'Лобби',
  kind: ChannelKind.voice,
  admissionClosed: false,
);

void main() {
  testWidgets(
    'closure separates admission, unknown, empty and final and never reposts',
    (t) async {
      FlutterSecureStorage.setMockInitialValues({});
      final requests = <String>[];
      var reply = Completer<http.Response>();
      final api = ApiClient(
        client: MockClient((request) async {
          requests.add('${request.method} ${request.url.path}');
          if (request.method == 'POST') {
            return http.Response(
              '{"id":"room","revision":2,"revoked_leases":3}',
              200,
            );
          }
          return reply.future;
        }),
      );
      final owner = AdminTopologyMutationController(
        api: api,
        topologyProvider: () => const ChannelTopology(
          revision: 1,
          categories: [
            ChannelCategory(id: 'group', name: 'Основная', channels: [room]),
          ],
        ),
        refreshTopology: () async {},
        confirm: (_) async => true,
      );
      addTearDown(owner.dispose);
      await owner.actions.closeVoiceAdmission(room, 1);
      expect(
        owner.status,
        contains('Отключение участников ещё не подтверждено'),
      );
      await owner.actions.closeVoiceAdmission(room, 1);
      expect(requests, hasLength(1));
      Future<void> check(
        String phase,
        bool? empty, {
        int status = 200,
        int pending = 0,
      }) async {
        reply = Completer<http.Response>();
        final active = owner.inspectVoiceClosure(room);
        await owner.inspectVoiceClosure(room);
        expect(owner.busy, isTrue);
        reply.complete(
          http.Response(
            jsonEncode({
              'phase': phase,
              'room_empty': empty,
              'admission_closed': true,
              'pending_revocations': pending,
              'checked_at': '2026-12-28T11:00:00Z',
            }),
            status,
          ),
        );
        await active;
      }

      await check('revoke_pending', null, pending: 1);
      expect(owner.status, contains('Отключаем участников'));
      expect(owner.status, contains('нет данных'));
      await check('room_empty', true);
      expect(owner.status, contains('пуст'));
      expect(owner.status, contains('ещё не подтверждено'));
      await check('finalized', false, pending: 1);
      expect(owner.error, contains('Не удалось подтвердить'));
      expect(owner.status, isNull);
      await check('finalized', true);
      expect(owner.status, contains('подтверждено сервером'));
      await check('finalized', true, status: 503);
      expect(owner.error, contains('Предыдущие данные устарели'));
      expect(owner.status, isNull);
      await check('finalized', true, status: 403);
      expect(owner.error, contains('прав'));
      expect(requests.where((r) => r.startsWith('POST')), hasLength(1));
      expect(
        requests.where(
          (r) => r == 'GET /api/v1/admin/voice-channels/room/closure',
        ),
        hasLength(6),
      );
    },
  );
}
