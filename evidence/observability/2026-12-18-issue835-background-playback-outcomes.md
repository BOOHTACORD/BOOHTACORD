# Issue #835 — background playback admission and promotion outcomes

Base: `7bc375d383dea76452739312dd45e0660c6f7795`.
Tested source tree: `f0c8b866f68430a23af6affb1fee6d412ec82839`.

## Regression and correction

On the base, admission policy rejection, dependency failure, admission
timeout, promotion rejection, native and Dart promotion timeouts, promotion
dependency failures and cancellation all terminated as
`request/failed/dependency`. The expanded regression collected eleven
terminal events after flushing each fixture attempt and failed on the
nine misclassified terminals. The native method-channel contract also
failed on the base.

The Android plugin returns bounded codes for start rejection, promotion
timeout, start failure and cancellation. The Flutter session distinguishes
admission and promotion results while retaining the existing Boolean
entrypoints and generation guards. The existing background playback
observer separates authorization, request, ready and unexpected stop.

| Stage/outcome/reason | Terminal events |
|---|---:|
| authorize/rejected/conflict | 1 |
| authorize/failed/dependency | 1 |
| authorize/timeout/deadline | 1 |
| request/rejected/conflict | 1 |
| request/timeout/deadline | 2 |
| request/failed/dependency | 2 |
| request/cancelled/generation_changed | 1 |
| ready/success/none | 1 |
| stop/failed/dependency | 1 |

The existing playback admission policy, ordinary stop/leave/deafen
ownership and stale-request protections retain their behavior. The
unexpected stop observer remains deduplicated.

## Isolated runtime proof

The real Windows Flutter test engine (Flutter 3.47.7, Dart 3.13.5),
production telemetry SDK, controlled Android method-channel responses,
authenticated synthetic Go relay (Go 1.26.4), Collector 0.161.0 and
Tempo 2.10.3 exported and read back all eleven exact terminal span
identities. The fixture verifies the recorded stage, outcome, reason,
flow, visit, authenticated binding and runtime resource identity. The
actual provisioned Grafana 13.3.0 source queries matched these exact
trace sets: panel 41 eleven, panel 43 seven failures/timeouts, panel 50
three rejections/cancellations. The owned Grafana instance was removed.

The final source-tree run passed in 20.845 seconds. Four source iterations
passed; a separate final infrastructure attempt failed during Grafana
startup and passed after the provisioned dashboard became ready.
Sanitized receipt SHA-256:
`68483e209344053f311d17ba76ade44189416241e59901a3b768ad1395c2a887`.
Final Go runtime log SHA-256:
`9642ee900e234994424939c53a4288541ad868ed6cb0b08fd373976bfc60b96d`.
The base RED log SHA-256:
`7fe86cd6205dd1fc562c351ccb94f1aa9999485e16ddf08835c388a1ff1a1b45`.
No raw trace identities or untrusted platform error text are published.

## Source and device verification

- Focused Flutter/native channel regressions: 22 PASS on the tested tree.
- Full Flutter suite: 2,168 PASS, five declared skips on the same
  production source before the final test-only refinements.
- Full Flutter analyzer: PASS with 113 informational diagnostics,
  no warnings or errors.
- Android `:boohtacord_voice_foreground:testDebugUnitTest`: actual
  Kotlin plugin compiled with local JDK 21, Gradle 9.3.1 and legacy
  Kotlin mode; eight JUnit tests passed without skips or failures.
  Log SHA-256:
  `7b4b16f84bb2a12a44aa8a6fcb38443c577d8737778c0d48fc6c17c962b3e069`.
- Signal catalog (318 entries), product-map generation/transition,
  flow contract freshness and client parity registry checks: PASS.
  Sixteen focused Python catalog and action-history tests passed.

The runtime fixture exercises the actual native Flutter SDK and the
isolated observability pipeline with controlled Android responses.
No connected Android device was available. Physical Android playback,
installed-native delivery, production rollout/readback and audibility
remain NOT_RUN. The hosted PR checks remain required for merge.
