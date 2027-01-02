# Physical Mac startup and sender telemetry (#98, #325)

`python3 -m tools.qa.macos_sender.run` provisions only the owned5060/5061/5062 API/proxy/Tempo and5063/5064/5065 SFU port set. It pauses after preparation: obtain the coordinated Flutter SDK lease before sending Enter. It runs storage/session and sender regression tests, builds an independent Debug bundle, then retains the owned stack until the second Enter. API image builds are coordinated separately. The private Flutter copy keeps the repository's `clients/flutter` layout and includes only the pinned desktop-updater build support needed by its Xcode phase. The source copy preserves directories named build inside app lib. Private defines/binaries contain disposable credentials and are removed with the marked temporary work directory.

The entry uses production TracedAppState, API secure-cookie/Origin handling, native WebRTC, window startup, telemetry and widgets. A QA-only platform wrapper delegates to the actual installed native FlutterSecureStorage implementation and replaces only its service accountName with a unique owned namespace. It retains legacy usesDataProtectionKeychain=false and forbids readAll/deleteAll. It never accesses or deletes user Keychain items. Startup restore is scoped to this real isolated native service, not historical production credentials. In-memory storage is not used. The cleanup case deletes only the two known keys inside the owned namespace.

Run `python3 -m tools.qa.macos_sender.observe --work <marked owned path> --mode startup --index 0` for a cold session and distinct indices for warm restores. Sender modes healthy/stall/failure/restart use the actual native screen publication of the QA app's own synthetic window, never the whole user desktop. A persistent owned browser peer joins QaVoice. Chromium reserves SIP port5060; only the disposable headless browser is launched with --explicitly-allowed-ports=5060. A first blocked-browser preflight is retained honestly.

The slow case pauses only the labelled owned API container for20 seconds. The failure case requests a6-second stop/restart interval for that same API. The receipt records the measured interval including Docker stop/start overhead; it must not be labelled an exact6 seconds. The real underlying HTTP transport receives no fabricated responses. Local sample changes, fixed diagnostic event classes, numeric durations and HTTP statuses are observed; identifiers, cookies, tokens, URLs, device labels and payload content are excluded. HTTP report observation allowlists existing numeric/enumerated measurement fields. It forwards AbortableRequest without wrapping away its cancellation semantics.

Do not start physical window capture or claim visible presentation while the Mac is locked. Documented Computer Use is used for actual GUI review; inline-only captures are described honestly if no export API exists. Native first-frame callbacks and CLI state do not substitute visual review. Record actual build SDK versions, host load and concurrent QA; those timings are not an idle production network baseline. The repository-pinned SDK can differ from the local build SDK and must not be relabelled.

All attempts archive old receipts before preflight and write RUNNING/FAIL/PASS only from fresh native events with a matching case index. Only the returned subprocess PID is terminated, never other apps. Cleanup must finish the owned namespace case, stop the browser peer, close the owned app, then send the worker Enter to remove labelled resources and private builds. Original synthetic screenshots remain under ignored .out; never stage generated media. Missing physical platforms, audible quality, historical startup root cause and broader lifecycle/hardware cases remain NOT_RUN/PARTIAL.

## Paired native macOS sender → production Web viewer (#787)

After the existing runner has produced a fresh Debug app and the coordinated Flutter SDK lease has been released, start one real Web viewer against the same owned API/SFU stack. The receiver uses the existing `qa_sender_peer` fixture, joins `QaVoice`, selects the native publication in the production Web app, and waits for a decoded frame plus a fresh sender sample in the selected stream's statistics panel. It observes the authenticated `/api/v1/realtime` WebSocket but retains only event count and fixed platform/client checks; raw event payloads, lease IDs and track SIDs are never written. The output screenshot is a synthetic QA window capture, not a quality or capacity result.

In terminal A, start the Web viewer from the checkout root. Use a free case index from 1–20 and keep `QA_STAGE_OUT` within the run's ignored `.out` directory:

```sh
export QA_STAGE_INPUT=<owned-work>/browser-private.json
export QA_STAGE_OUT=.out/<run-name>
export QA_STAGE_INDEX=20
export QA_STAGE_SCREENSHOT="$QA_STAGE_OUT/receiver-$QA_STAGE_INDEX-web-pair.png"
export NODE_PATH=<checkout-with-web-dependencies>/clients/web/node_modules
node tools/qa/macos_sender/web_pair_receiver.mjs
```

In terminal B, wait until `receiver-20-ready.json` exists, then launch the actual native sender with that same run name, work path and index:

```sh
while [ ! -f "$QA_STAGE_OUT/receiver-$QA_STAGE_INDEX-ready.json" ]; do sleep 1; done
BOOHTACORD_QA_RUN_NAME=<run-name> BOOHTACORD_QA_STAGE=1 \
BOOHTACORD_QA_RESOLUTION=1080 BOOHTACORD_QA_FPS=60 BOOHTACORD_QA_STATIC=0 \
BOOHTACORD_QA_PUBLISH_SECONDS=110 BOOHTACORD_QA_CAPTURE_COUNTERS=0 \
QA_NATIVE_MODE=motion python3 -m tools.qa.macos_sender.observe \
  --work <owned-work> --mode healthy --index "$QA_STAGE_INDEX"
```

Both receipts must be fresh and report `PASS`. The Web receipt includes only authenticated-session/voice state, selected decoded output, the count and fixed scope of native telemetry events, sender freshness, and the separate `Цель:` label. It does not establish a five-minute/two-device gate, physical-compositor presentation, audio fidelity, hardware quality or capacity. Clean up the owned Web viewer and native app, run the known-key namespace cleanup, then send the runner its cleanup Enter.

The published classifier regression reproduces a Dart HTTP TimeoutException being mislabeled network because LiveKit exports an identically named exception. Narrowing the classifier import preserves the transport deadline and cancellation behavior. The direct-loopback IO probe creates a real IOClient inside a test-only HttpOverrides scope so the Flutter-test default HTTP400 stub cannot substitute for the real transport; five requests are checked in one test. Physical retries retain their original build/source hashes.

## Stage baseline and regression runtime (#329, #332)

This is the same physical Mac entry, owned stack and existing Web screen-profile viewer. It is not a second media harness. `stage_baseline` verifies a fresh BUILT proof and exact executable SHA before starting either endpoint. Keep the original baseline application library, backend image and Web source manifests separate from every instrumented/candidate artifact. Candidate copies use the canonical SOURCE ONLY vendor file list, not Android `.cxx`, Pods, ephemeral symlinks or build directories. A private codec overlay is recorded before calculating the compiled library digest; it never modifies production composition.

The diagnostic prototype uses 30 seconds of warmup and 60 seconds of steady observations. Run after the coordinated build lease is released and other QA compilers/emulators have stopped:

```sh
BOOHTACORD_QA_RUN_NAME=qa329332-20261013 python3 -m tools.qa.macos_sender.stage_baseline --work .out/qa329332-20261013/owned-candidate --indices 8 --capture-counters --source-proof candidate-build-proof.json
BOOHTACORD_QA_RUN_NAME=qa329332-20261013 python3 -m tools.qa.macos_sender.stage_analysis --indices 8
```

Each case archives previous readiness, measurements and negotiation receipts before preflight. Existing bounded viewer accounts are re-used only when a prior same-case owned readiness record proves creation/login; the next session still authenticates through the real API. This avoids needless registration retries and honors server login/registration limits. Never reset the limiter or rotate identities/IPs to evade it.

For a five-minute #666 stage sample, build the private QA app from this revision
and add `--soak` to `stage_baseline`. This runs 30 seconds of warmup and at least
300 seconds of steady browser observations while the Mac publisher remains live.
Archive each repeat before comparing it with the next. Run lifecycle, metadata
and fault cases separately. The co-hosted headless viewer reports browser
callbacks and decoding; physical paired presentation and audio require their
own runs with independent viewers.

In each native minute, `capture_snapshots` counts all polls. The usable count and
`capture_max_gap_ms` use active snapshots with an accepted-frame counter. Legacy
counter-only observations lack generation checks. New captures start a fresh rate
interval after a generation, engine, source class, source size or profile change.
A zero rate is measured. A missing interval is unknown. If `multiple_active_layers`
is true, compare `native_stage_windows[].layers` by reported slot. The overall
encoded and sent rates, encode time and QP are null to avoid pooling layers.
A slot is not a persistent track identifier across reconnects.

For the explicit moving-scene matrix use `--profile 720p30`, `720p60`,
`1080p30`, or `1080p60`. Use a free owned case index for each run and include
`--display` for the reviewed fullscreen monitor case. Omitting `--profile`
retains the original index-based motion and static scenarios.

`--metadata` reads the native publisher account once through the authenticated API, binds its private cache to the owned configuration, derives the authorized room independently from API topology and imports the current production descriptor parser. It checks foreign origin/account/room rejection, one video subscription, then disconnects/reconnects the same viewer with a refreshed credential and validates a late-viewer attribute. The old baseline Web scaffold and current parser have separate source manifests. Current independent motion30/text60 behavior requires the current API image; the historical baseline API rejected those pairs.

`--display` is permitted only for an opaque fullscreen synthetic scene on the single enumerated display. The native entry pauses at `verify_fullscreen_display`; review an original through documented Computer Use before continuing the matching case. Inline-only originals have byte length/digest receipts, never an invented exported PNG. A nominal profile ID does not prove actual dimensions: capture longer-edge limits and encoder both-axis bounds are distinct and are measured separately.

`QA_NATIVE_CAPTURE_DIAGNOSTICS=0|1` runs off/on with one exact binary. Off counters and native configuration confirmation are unavailable, not zero. Queue-policy clocks remain active, and the metadata writer may remain pending while counters are off; record that confound. Rates use host monotonic sample gaps; RTC stamps are only freshness/reset guards. Encoded/sent FPS, selected publisher transport, reported encoder name/efficiency, codec-dependent QP and decoded callbacks are separate observations. No stage silently fills unknowns from requested FPS. Static callbacks can repeat one content frame and do not prove unique motion.

A same-host 90-second prototype cannot close the five-minute/two-physical-device presentation gate or establish hardware capacity. Signed Release, approved overhead budget, audio fidelity, static idle cadence and unobserved stages remain explicit NOT_RUN. Generated originals stay under ignored `.out`. Before publishing, run the two known-key namespace cleanup with the current signing identity, stop only owned processes, dispose all compiled/private credential files and remove the separately tagged current API image in addition to the original worker resources. Preserve sanitized historical receipts and source-attributed failures.

## Protected descriptor API acceptance (#328)

After the owned current API and Vite viewer are ready, with no performance window active, run:

```sh
QA_STAGE_INPUT=<owned-work>/browser-private.json QA_DESCRIPTOR_ACL_OUT=<ignored-output>/descriptor-acl-runtime.json node tools/qa/macos_sender/descriptor_acl.mjs
```

The test creates exactly two disposable fixture accounts, authenticates each through the secure-cookie API and joins the real SFU. It checks Origin, missing authentication, cross-account ownership, identical retries, revision conflicts/staleness, explicit Text60, revoked lease/session and server-canonical scope in real attributes. It creates no video subscriptions. The small acceptance scope parser is identified separately from the production Web reader round-trip.

For a retry in the same owned stack after these two accounts have already been created by this test, set `QA_DESCRIPTOR_ACL_EXISTING_FIXTURE=1`; it reuses exactly those accounts and authenticates normally. Respect `429/Retry-After`; do not reset limits or rotate identities. Fresh setup requires successful creation rather than silently adopting an arbitrary existing account. Reports include only fixed case names, numeric status/revision checks and cleanup outcomes. Raw attributes, account/lease IDs and credentials remain in memory. The headless browser certificate-error exemption is explicit and does not claim browser trust-chain acceptance.

The reverse Web source writes `motion_intervals` and `text_intervals` in
`web-sender.json`. Both start with an independent WebRTC baseline. Per-second
entries use the browser's own elapsed time. Inspect `captureFps` from
`media-source.frames`, `encodedFps` from `framesEncoded`, `sentFps` from
`framesSent` and the selected local ICE protocol separately. A null value means
the counter or a comparable interval was unavailable. A zero rate means the
counter did not advance. These intervals cannot prove SFU forwarding, physical
capture or remote presentation. The mode names describe the metadata sent.

For the reverse reader check, serve `tests/screen_profile/descriptor_sender.html` with its current production metadata modules in the owned Vite copy, then run:

```sh
QA_STAGE_INPUT=<owned-work>/browser-private.json QA_DESCRIPTOR_REVERSE_OUT=<ignored-output>/reverse328 QA_DESCRIPTOR_REVERSE_DURATION=180 QA_DESCRIPTOR_REVERSE_MOTION=30 node tools/qa/macos_sender/descriptor_reverse.mjs
```

It reuses the same owned ACL source account, sets its fixed synthetic display label, publishes one moving canvas and sends metadata through the production publisher/client with fresh track settings and sender parameters. The Node secure-cookie context bridges only the exact protected descriptor request; no SDK metadata privileges are added. Start the same candidate native receiver branch first and wait for its actual SFU-joined observation, then launch this source. Motion is initially published; the command switches to Text after30 seconds and holds a bounded180-second lifetime. The source accepts60–180 seconds total and15–70 seconds Motion; defaults use120 seconds total and half that interval for Motion. Native mode observation stays bounded85 seconds, visual acknowledgment180 seconds, and the receiver host workflow300 seconds. Open the actual production viewer/Statistics, review an original screenshot, and acknowledge the owned review control; the small QA pattern overlay is not decoded-media evidence. A Web counterpart PASS alone cannot pass the native reader gate; join both current receipts. Reports retain declared configuration, measured dimensions and physical presentation unknowns separately. Retries archive old readiness/results, and cleanup unpublishes, releases the lease and logs out.

[Approved #666 M1 thresholds and offline assessment](presentation.md)
