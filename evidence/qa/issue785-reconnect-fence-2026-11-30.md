# Issue 785: reconnect event ownership, 2026-11-30

Status: **BLOCKED** for full issue acceptance. This local evidence does not
prove physical audibility, installed-client behavior, iOS or production.

## Observed behavior and source changes

- A `RoomReconnectedEvent` callback could wait for a remote-track subscription
  and then act on a replacement room or after server revocation. Focused tests
  reproduced both failures on the original source. After the fix, the callback
  rechecks the captured room, lifecycle ownership and disconnect notice.
- A further test reproduced the old callback setting `connected` after a new
  `RoomReconnectingEvent` in the same room. A per-listener event revision now
  invalidates that completion. These are deterministic unit-level race tests,
  not physical or native media measurements.
- The initial registered Android gate was stopped deliberately after this third
  race was found: its Flutter unit stage was `BLOCKED` by three declared skips,
  and it did not produce a final report. Its partial results do not certify the
  later source. An initial contracts run on the earlier source failed because
  the existing LiveKit source hash no longer matched; the source-only
  revalidation is recorded separately without changing historical evidence.

## Local WebSocket/media experiment

- On clean `master@8af1adcf658cbdc1944787cded84608738c6e696`, a local owned
  application-WebSocket fault proxy was paused for 65.987 seconds while the
  independent API and LiveKit services continued. Two browser clients used
  synthetic audio. Receiver packets increased from 59 to 3066, the same media
  peer remained connected, and the sender showed connected voice. The app
  socket began closing and a new socket waited during the outage; after the
  proxy resumed, a fresh `connection.ready` was observed. Source before and
  after matched and owned resources were removed. The captured 1440px image
  showed separate chat/roster recovery and connected voice with two participants.
- The first proxy run was `FAIL` due to an overly strict harness assertion that
  required a fully closed WebSocket while its proxy was paused; it was in
  `CLOSING`. The corrected repeat above accepts `CLOSING` or `CLOSED` and still
  requires a new ready event after unpause. Earlier Playwright-message routing
  attempts are not evidence of a complete blackhole: an initial ready message
  appeared despite the route instrumentation. Two other attempts failed during
  local account setup before fault injection; one recorded
  `net::ERR_NETWORK_CHANGED` in a later diagnostic run.

## Android listener observation

- An owned API 35 AOSP **x86_64** emulator named `BOOHTACORD_QA_785_1130`
  (`emulator-5570`) received synthetic audio from an independent Chromium
  sender against an owned API/PostgreSQL/LiveKit stack. Product snapshot:
  `8af1adcf658cbdc1944787cded84608738c6e696`, worktree SHA256
  `a4abfc50e284769f9acfe2d855d93d545e483cb0fd44cebffe9d21324a7ae66a`.
  This was before the later same-room event-revision change.
- Android Home lasted 120 seconds. Playback foreground service was active and
  microphone service inactive at all five samples. Receiver RTP increased
  from 44 to 6241 packets by resume; the same Room and application socket
  were connected afterward, and decoded audio counters continued to advance.
  The source-resolution screenshot showed listener mode, two participants and
  a connected voice dock. Emulator speaker output and human audibility were
  not measured. No physical device, screen lock, Wi-Fi/LTE switch or iOS test
  was performed.
- The raw local runner's `result.json` incorrectly hardcodes an ARM64 runtime
  and a different AVD name. The ABI, API level and AVD name above were queried
  directly from this owned emulator; the original result was not overwritten.
  Correcting the runner itself remains open. Runtime and raw reports are in the
  isolated Linux worktree under `.out/android-pair-20261130/`.

## Final source and registered acceptance

- Final runtime candidate: `8af1adcf658cbdc1944787cded84608738c6e696`,
  worktree SHA256
  `0a7f30e9e7159ea35b1cd6112f3ed2876391f2ba21945e76ae4be34a43c929a5`.
  The complete Flutter suite passed 2080 tests with three declared skips;
  the native contracts runner passed 1939 tests with 28 skips plus its other
  suites. These skipped rows remain NOT_RUN. Focused Flutter analysis passed.
- The first final-source registered Android report ended **FAIL** before all
  12 native checks could start: the separate QA stack belonging to another
  task occupied ports 4880/4881. Its component capture stage passed; the
  report and failure are retained under `.out/local-features/20261130-155333/`.
- After the ports became available, a fresh registered report on the exact
  candidate ended **FAIL**: 14 stages passed, Flutter unit was **BLOCKED** by
  three skips, and Android deafen failed once with a LiveKit/WebRTC
  `Invalid ICE parameters` negotiation error. Its 200 images have not all
  been visually reviewed. Source stability passed. The standalone deafen test
  subsequently passed twice on the candidate and twice on clean master; the
  original failure's cause is unknown and no fix for it is claimed. Report:
  `.out/local-features/20261130-160551/`.
- The registered final-source Android listener pair passed on the owned API 35
  x86_64 AVD: 120 seconds on Android Home, same Room after resume, receiver RTP
  40 to 6233 packets and playback service active throughout. The inspected
  source-resolution image showed listener mode, two participants and connected
  voice. The paired microphone test also passed for 120 seconds with the
  microphone foreground service active at all five samples and the independent
  browser receiver observing RTP. These are scoped transport results, not
  physical audibility or secure-lock evidence.
- Both raw Android reports incorrectly name the AVD/ABI; the microphone report
  additionally says the product source was clean, although it included this
  uncommitted change. The source identity above and direct ADB observations are
  authoritative for these runs; the original raw artifacts are unchanged.
  Correcting the hardcoded runner metadata remains open.

## SDP credential fidelity and updated master — 2026-11-30

- On base `2cdd98754c325dfcb47755916970ce9c0b01edc6`, a synthetic SDP
  with all-numeric ICE credentials beginning with zero reproduced a separate
  defect: `sdp_transform` parsed those opaque values as numbers and its
  writer discarded the leading zeros. Two regression tests failed before
  correction and pass afterwards, including one through `Transport` and a
  fake peer connection. A third test verifies that changed section ownership
  falls back to the original SDP. The fix restores the original credentials per
  session/media section before applying or sending the transformed offer.
- The earlier deafen failure reported an ICE mismatch, so this defect is a
  plausible explanation, but the original credentials were not retained and
  the cause of that specific failure is **not established**.
- A fresh registered Android run against the synchronized candidate at
  `2cdd987` with worktree SHA256
  `2d1d8de38a728ddd42613e7b95b9d230cf1c5e63ef7b02ba2d0184e266f24014`
  completed all 12 Android stages PASS and source-stability PASS. The full
  Flutter suite had 2096 passes and three skips, making its stage and the
  complete report **BLOCKED**. Flutter component captures and paired Web
  build passed. Only the relevant listener image was visually inspected; the
  entire capture collection remains NOT_RUN for visual review. Report:
  `/root/boohtacord-issue785-sync-linux/.out/local-features/20261130-222745/`.
- On Android 15/API 35 x86_64 AVD `BOOHTACORD_QA_785_SYNC`, the listener pair
  remained in Android Home for 120 s; the playback service was active and
  decoded audio and RTP advanced. The resumed screenshot showed connected
  listener mode and two participants. The independent Web receiver in the
  microphone pair observed increasing inbound RTP across its 120 s background
  interval. Both are PASS_SCOPED transport observations, not audible-output
  proof. Raw runners still misidentify AVD/ABI and source cleanliness; the ADB
  identity and source fingerprint above are authoritative.
- After source formatting, copyright headers and the package changeset, the
  Android deafen test passed again on source worktree SHA256
  `c405895b2cc380161c82e42f6eaeec6a0707a88b119481d97ca6c62b5af27618`.
  The full LiveKit package suite passed 458 tests with two skips; focused
  static analysis passed. Package-wide analysis passed with three pre-existing
  informational lints after preparing the example dependencies. Native
  contracts had 1979 passes / 28 skips and the additional contract suites
  passed on the preceding source snapshot.
- Physical Android/iOS, audible output, long-duration/real-network acceptance,
  installed release and production remain NOT_RUN. The source changes remain
  uncommitted at the time of this observation; no CI, merge, production
  deployment or issue closure was claimed for that snapshot.

## Owner exception and synchronization — 2026-11-30

- The owner explicitly authorized skipping unavailable checks and closing
  issue #785 after merge. This is a delivery exception, not evidence that
  physical-device, audibility, iOS or production checks passed. Production
  deployment still requires separate owner confirmation.
- At validation time the candidate was an uncommitted worktree based on master
  `d6ef0044b8c8b69195ae3e2eeece15fc02d367af`; changed product files are
  unchanged from the prior candidate. Flutter: 2096 passed / 3 skips; the
  focused regressions: 7 passed; LiveKit package: 458 passed / 2 skips.
  The Linux native contract runner passed 1981 tests / 28 skips and its
  additional suites; the PowerShell contract verifier passed on Windows.
- The broad Windows Python contract runner failed in this environment. A
  representative baseline sample on clean master reproduces missing CMake
  and incompatible shell errors; Linux native contracts are the passing
  execution. A full clean-master Windows comparison is retained separately
  under the ignored local runtime output; no Windows failure is labeled PASS.

- On this base a fresh registered Android run passed all 12 native stages,
  the 712-test component stage, paired Web build, and source stability. Its
  full Flutter stage passed 2096 tests with three declared skips, so the raw
  report is **BLOCKED**; it remains unchanged at
  `/root/boohtacord-issue785-final-linux/.out/local-features/20261130-232534/`.
  Runtime source fingerprint before this documentation update:
  `2b0f0121172fe815cc20c99f2a5c070e0cd01c00c5cdf1f2b191f66a40a5c598`.
  The 120-second Android listener and microphone pairs both passed their
  scoped RTP checks, as did deafen. Relevant listener, audio settings,
  connection-status and screen-settings images were reviewed at source
  resolution; the full generated image catalogue was not reviewed.
- One opt-in skipped Flutter test was subsequently run through the Go native
  tracing harness with isolated local Collector/Tempo and passed: the
  synthetic trace reached Tempo and the private message was not present.
  Its first attempt failed when local Tempo became unavailable; keeping WSL
  active and retrying succeeded. Two macOS-only cases remain NOT_RUN.
- The entire broad Windows Python suite was repeated on clean master: it had
  the same set of failing test names as the candidate (one changed from ERROR
  to FAIL), including unsupported POSIX `fcntl` imports and missing CMake.
  Both failed results are preserved in local ignored logs. Linux native
  contracts passed; this comparison does not turn the Windows failures into
  a PASS.
