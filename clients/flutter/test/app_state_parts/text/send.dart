part of '../../app_state_test.dart';

class _LostReceiptApi extends _FakeApi {
  _LostReceiptApi(super.value) {
    failTextSends = 1;
  }
  int lookups = 0;
  @override
  Future<ChatMessage?> findSentText(
    String conversation,
    String client,
    String owner,
  ) async {
    if (++lookups == 1) throw const ApiFailure('slow down', status: 429);
    return ChatMessage(
      id: 'saved',
      channelId: conversation,
      clientMessageId: client,
      authorId: owner,
      body: 'first',
      createdAt: DateTime.utc(2026, 9, 20, 1),
      deleted: false,
      revision: 1,
    );
  }
}

void _registerTextSend() {
  test(
    'outbox retry recovers a throttled receipt after lost response',
    () async {
      final api = _LostReceiptApi(topology);
      final state = AppState(api);
      addTearDown(state.dispose);
      await state.initialize();
      expect(await state.send('first'), isFalse);
      final id = api.textSendIds.single;
      expect(await state.send('next'), isTrue);
      expect(await state.retryTextSend(id), isTrue);
      expect(api.textSendIds, hasLength(2));
      expect(api.lookups, 2);
      expect(
        state.messages.where((m) => m.clientMessageId == id).single.id,
        'saved',
      );
      expect(state.messages.last.body, 'next');
    },
  );

  test('outbox drops queued sends when a channel is archived', () async {
    final gate = Completer<void>();
    final api = _FakeApi(topology)..textSendGate = gate;
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();
    final first = state.send('one');
    final second = state.send('two');
    state.workspace.topology = const ChannelTopology(
      revision: 2,
      categories: [],
    );
    gate.complete();
    expect(await Future.wait([first, second]), [false, false]);
    expect(api.textSendIds, hasLength(1));
    expect(await state.send('three'), isFalse);
    expect(state.conversation.blockedSendRetries, hasLength(2));
  });

  test('outbox preserves a realtime deletion against late HTTP', () async {
    final gate = Completer<void>();
    final api = _FakeApi(topology)..textSendGate = gate;
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();
    final first = state.send('one');
    final draft = state.messages.last;
    final row = ChatMessage(
      id: 'message-2',
      channelId: textChannel.id,
      authorId: 'account-1',
      body: '',
      deleted: true,
      revision: 2,
      createdAt: DateTime.utc(2026, 9, 20, 1),
      clientMessageId: draft.clientMessageId,
    );
    api.messagePageGate = Completer<ChatMessagePage>()
      ..complete(ChatMessagePage(messages: [row], nextCursor: null));
    await state.refreshSelectedTextHistory();
    await state.refreshSelectedTextHistory();
    final beforeHttp = await first.timeout(
      const Duration(seconds: 1),
      onTimeout: () => false,
    );
    gate.complete();
    expect(
      beforeHttp,
      isTrue,
      reason: 'authoritative history should release the next operation',
    );
    await Future<void>.delayed(Duration.zero);
    expect(await first, isTrue);
    expect(
      state.messages
          .where((m) => m.clientMessageId == draft.clientMessageId)
          .single
          .deleted,
      isTrue,
    );
    expect(await state.retryTextSend(draft.clientMessageId!), isFalse);
  });

  test('outbox snapshots equal drafts in FIFO order without waiting', () async {
    final gate = Completer<void>();
    final api = _FakeApi(topology)..textSendGate = gate;
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();
    final mentions = ['account-2'];
    final files = [
      const MessageAttachment(
        id: 'file',
        originalName: 'note.txt',
        sizeBytes: 3,
      ),
    ];
    final first = state.send('same');
    final second = state.send('same');
    final third = state.send(
      '',
      attachments: files,
      mentionUserIds: mentions,
      replyToId: 'original',
    );
    files.clear();
    mentions.clear();
    final pending = state.conversation.pendingTextSends;
    final ids = pending.keys.toList();
    final statuses = pending.values.map((m) => m.sendStatus?.name).toList();
    gate.complete();
    expect(await Future.wait([first, second, third]), [true, true, true]);
    expect(statuses, ['sending', 'queued', 'queued']);
    expect(ids.toSet(), hasLength(3));
    expect(api.textSendIds, ids);
    expect(api.sentAttachmentIds, ['file']);
    expect(api.sentMentionIds, ['account-2']);
    expect(api.sentReplyToId, 'original');
    expect(state.messages.where((m) => m.body == 'same'), hasLength(2));
  });

  test('outbox retry targets one operation even with identical text', () async {
    final api = _FakeApi(topology)..failTextSends = 1;
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();
    expect(await state.send('same'), isFalse);
    final id = api.textSendIds.single;
    expect(await state.send('same'), isTrue);
    expect(api.textSendIds.last, isNot(id));
    expect(await state.retryTextSend(id), isTrue);
    expect(api.textSendIds.last, id);
    expect(state.messages.where((m) => m.body == 'same'), hasLength(2));
  });

  test('outbox counts emoji code points at the server limit', () async {
    final api = _FakeApi(topology);
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();
    for (final count in [7999, 8000, 8001]) {
      expect(await state.send('🙂' * count), count <= 8000);
    }
    expect(api.textSendIds, hasLength(2));
  });
  test('adds a server-confirmed message to the conversation', () async {
    final api = _FakeApi(topology);
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();

    final sent = await state.send(
      'Новое сообщение',
      replyToId: 'message-reply-target',
      mentionUserIds: ['account-2', 'account-2'],
      attachments: const [
        MessageAttachment(id: 'file-1', originalName: 'file.txt', sizeBytes: 3),
      ],
    );

    expect(sent, isTrue);
    expect(state.messages.last.body, 'Новое сообщение');
    expect(state.messages.last.replyToId, 'message-reply-target');
    expect(api.sentReplyToId, 'message-reply-target');
    expect(api.sentMentionIds, ['account-2']);
    expect(api.sentAttachmentIds, ['file-1']);
    expect(state.messages.last.attachments.single.id, 'file-1');
    expect(state.sending, isFalse);
  });

  test('reuses the text send ID after an uncertain failure', () async {
    final api = _FakeApi(topology)..failTextSends = 1;
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();

    expect(await state.send('Привет', replyToId: 'message-1'), isFalse);
    final failed = state.messages.last;
    expect(failed.sendStatus, MessageSendStatus.failed);
    expect(failed.clientMessageId, api.textSendIds.single);
    expect(await state.retryTextSend(failed.clientMessageId!), isTrue);
    expect(api.textSendIds[1], api.textSendIds[0]);
    expect(
      state.messages.where((message) => message.body == 'Привет'),
      hasLength(1),
    );

    expect(await state.send('Другой текст'), isTrue);
    expect(api.textSendIds[2], isNot(api.textSendIds[1]));
  });

  test('counts Unicode code points for the message limit', () async {
    final api = _FakeApi(topology);
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();

    expect(await state.send('🙂' * 5000), isTrue);
    expect(state.messages.last.body.runes.length, 5000);
  });

  test('allows attachment-only TEXT messages but rejects a blank draft without files', () async {
    final api = _FakeApi(topology);
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();

    expect(await state.send(''), isFalse);
    expect(api.textSendIds, isEmpty);
    expect(
      await state.send(
        '',
        attachments: const [
          MessageAttachment(
            id: 'file-image',
            originalName: 'clipboard.png',
            sizeBytes: 4,
          ),
        ],
      ),
      isTrue,
    );
    expect(api.sentAttachmentIds, ['file-image']);
    expect(state.messages.last.body, isEmpty);
    expect(state.messages.last.attachments.single.id, 'file-image');
  });

  test('reconciles a lost text acknowledgement with server history', () async {
    final api = _FakeApi(topology)..failTextSends = 1;
    final state = AppState(api);
    addTearDown(state.dispose);
    await state.initialize();

    expect(await state.send('Привет'), isFalse);
    expect(state.messages.last.sendStatus, MessageSendStatus.failed);
    api.committedTextClientId = api.textSendIds.single;
    await state.selectChannel(textChannel);
    expect(
      state.messages.where((message) => message.body == 'Привет'),
      hasLength(1),
    );
    expect(state.messages.last.sendStatus, isNull);
    expect(await state.retryTextSend(api.textSendIds.first), isFalse);

    expect(await state.send('Привет'), isTrue);
    expect(api.textSendIds.last, isNot(api.textSendIds.first));
  });
}
