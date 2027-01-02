# Flutter server address persistence and sign-in

2027-01-02 · #1071 · #143 F01 · historical #133 · owner Flutter session

## Scope

Base `afb44f995ecfd445f6302ca4db42ae0bfbff2561` plus the Flutter changes
in this PR. Windows, Flutter 3.47.7, Dart 3.13.5. Synthetic addresses only.

The previous dialog closed before validation and swallowed save failures.
The preferences plugin could update its process cache and report false
without writing the new server address to disk. UI and cache then showed
the new value while a fresh load returned the previous one. With an
exception during the write the cache could disagree with the running
session too. There was no visible explanation in six injected failures.
These tests did not demonstrate any cross-server credential disclosure.

## Expected behavior and result

- Invalid input including an empty HTTPS host is rejected before session
  cleanup. Appending the API path must not create a host for an empty URL.
- The dialog retains input and shows a retryable error if storage fails.
  Saving disables a second submit and dismissal until the operation ends.
- On a false return or a thrown write, reload preferences from storage.
  Only a confirmed, distinct new value can prove that an ambiguous write
  succeeded. If reading fails, subsequent initialization must reload before
  trusting the cached origin.
- A storage failure after cookie cleanup begins leaves the session signed
  out. A failure before touching credentials can restore the old scope.
  Do not resume a stale generation after a cleanup error.

## Local checks

Run in `clients/flutter` with the locked dependencies.

```sh
flutter test --no-pub --concurrency=1 --reporter expanded \
  test/session_lifecycle/server_address_test.dart \
  test/session_lifecycle/server_address_widget_test.dart \
  test/session_lifecycle/server_address_boundary_test.dart
flutter test --no-pub --concurrency=1 --reporter expanded \
  test/session_cookie_origin_test.dart test/api_session_restore_test.dart \
  test/session_lifecycle/ test/native_r1/storage_test.dart \
  test/api_client_storage_options_test.dart \
  test/maintenance_socket/server_failure_test.dart test/auth_screen_test.dart
flutter analyze --no-pub --no-fatal-infos
```

18/18 new tests, 68/68 extended checks, 67/67 registered auth checks passed.
These sets overlap. Targeted analysis of all 11 changed Dart files passed
with fatal infos. Full analysis completed with 97 info diagnostics, no
errors or warnings. The local Dart dependency check passed.

## Visual comparison

At 390 × 844 the same widget harness rendered the original and updated
AuthScreen with fake storage and HTTP. The initial edit captures matched.
Before the fix a refused write showed B on the login screen, identical to
the new successful save. After the fix the screen behind the open dialog
still showed A, the input retained B, and the two-line storage error left
both actions accessible. An invalid URL had a distinct HTTPS explanation.
During the pending write the field and actions were disabled. Retry
succeeded and a new client after resetting the fake cache still read B.
No clipping of the error or buttons was visible.

## Two HTTPS origins

In a matching copy of the 11 Dart files, an untracked test used
HttpServer.bindSecure with synthetic session markers and real Flutter
session, transport and HTTP code. A client-scoped TLS context trusted
one temporary certificate. Negative controls rejected both origins.
Each run covered 15 cases with different ports on the same host and
15 cases on different loopback hosts at the same port. Each pair saw
68 requests on A and 52 on B. Results repeated twice, 240 requests per
run. No foreign or stale markers arrived. Four delayed responses per run
were rejected. Seven restart checkpoints used in-memory preferences and
secure storage, including failed writes and interrupted cleanup.
If deleting A's own credential fails, a restart on the unchanged A may
restore A's session on A. The in-process sign-out does not guarantee
durable logout after that failure. No A credential reached B.
These experiments do not establish crash safety of platform storage.

## Android local run

Windows, application 1.0.69 (105), API 35 x86_64 emulator only.
Targeted through an isolated ADB server. Kotlin incremental compilation
failed to close caches across drives C and Q in the initial attempt.
The repeat used process-local Gradle properties `kotlin.incremental=false`
and `kotlin.compiler.execution.strategy=in-process`.

```sh
./tools/qa/local_features/check.sh --platform android --base origin/codex/audit-1043-priority-fixes --real-stack \
  --native-device android:emulator-5594 --feature auth --feature chat --feature shell \
  --feature connection_status --feature idle_afk --feature screen --feature voice
```

Unit run on Windows, 2409 passed and 5 skipped. The runner reports BLOCKED
for that stage. Three telemetry tests passed separately on a local Collector
and Tempo in a matching copy. Two unrelated recovery_retry_test.dart desktop
updater checks require macOS. Their result on Windows remains NOT_RUN.

Both component capture stages and paired Web build passed. At 390 × 844,
the busy and rate-limit errors occupied one and two lines respectively
without covering the sign-in action. The startup retry button was visible.
The Android login / workspace / logout test passed on the actual local API.
Login and signed-out PNGs were byte-identical at 1080 × 1920. Both fields
were blank and the complete loopback address was visible above the version.
This native scenario does not inject preference failures or terminate the OS
process during a write.

Of 12 Android stages, 11 passed together. The listener test reached +1 at
teardown but ADB went offline and the driver lost its result. The combined
report remains FAIL. Two separate repeats with the same source passed via
`python -m tools.qa.local_features.native --platform android --device emulator-5594 --target integration_test/issue689_listener_test.dart --output <fresh-directory>`.
Both background scenarios measured 120 seconds, without acoustic validation.
Source before, after and at retry (prior to adding this evidence):
`8008f69e1f05b5f27640638e32eecc3745c2b4ef2d25d9263e0e28fcf80a96e0`.
