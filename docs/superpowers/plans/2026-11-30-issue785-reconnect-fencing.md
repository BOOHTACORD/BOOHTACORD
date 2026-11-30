# Issue 785 reconnect fencing implementation plan

> **For agentic workers:** Execute each step in this worktree and preserve the
> source-bound diagnostics; do not mark device or release gates as passed.

**Goal:** Prevent an old Flutter Room reconnect callback from changing the
current session after a delayed subscription update finishes.

**Architecture:** Preserve the existing subscription sync and reconnect flow.
After its asynchronous boundary, recheck the captured room, lifecycle owner,
and server disconnect before touching the current session. Test with a real
event listener and a deliberately held fake subscription.

**Tech Stack:** Flutter, Dart, LiveKit event listener, Flutter tests.

### Task 1: Reproduce stale reconnect

**Files:**
- Create: `clients/flutter/test/voice_scope/reconnect_stale_room_test.dart`
- Modify: `clients/flutter/lib/src/features/voice/room_events/connection.dart`

- [x] Add a test that emits `RoomReconnectedEvent`, holds a remote microphone
      subscription, changes `owner.room`, completes the old subscription, and
      asserts the new room remains listener-only with no microphone operation.
- [x] Run `flutter test --no-pub test/voice_scope/reconnect_stale_room_test.dart`
      in `clients/flutter`; confirm the test fails on the original source.
- [x] Immediately after `await syncRemoteVoiceSubscriptions(room)`, add:

```dart
      if (!owns() || disconnect.notice != null || !identical(this.room, room)) {
        return;
      }
```

- [x] Repeat the focused test, nearby reconnect and lifecycle tests, Flutter
      analysis, and applicable native/real-stack acceptance. Record the device
      and staging checks that cannot be run without pretending they passed.

The final guard also fences a newer reconnect event via a per-listener revision;
regressions cover room replacement, server revocation, and a later attempt.
