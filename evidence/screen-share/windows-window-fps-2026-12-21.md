# Windows individual-window capture diagnosis — 2026-12-21

Issue [#1012](https://github.com/BOOHTACORD/BOOHTACORD/issues/1012). Baseline master and production web/API `4763d0f5f0c9b5c5e1d8a4d91eb117571d5775b3`. Windows source was an individual window with target 1080p60. The installed production client and release gate require separate acceptance.

## Production observation

75 native sender samples: 5–53 FPS, mean 31.09, 14 at or below 15 FPS. Eight low Web presentation samples averaged 11.88 FPS. One aligned sender/viewer pair measured 9/11.5 FPS. Sender packet loss was zero in 73 measured samples. Typical RTT was about 3 ms and encode time about 6.6 ms per frame. This localizes an observed low-rate interval upstream of Web presentation.

## Isolated Windows reproduction

The user approved two synthetic local windows. A separate WinForms process paints changing content and counts actual paints. The native Flutter integration target creates an independent receiving PeerConnection and reads linked outbound `media-source.frames`, `framesEncoded`, and remote `framesDecoded` deltas across three eight-second windows. No production session or user content is involved.

Both baseline and preview candidate used the same pinned `libwebrtc.dll` SHA-256 `5c9c21dd84091f6d2ca826201bc8e9226e17c0b336f08be634331745584fbb44`.

| Variant | Run | Painted source (mean) | Captured | Encoded | Decoded | Native preview time |
|---|---:|---:|---:|---:|---:|---:|
| Baseline | 1 | 63.29 | 44.69 | 44.69 | 44.69 | — |
| Baseline | 2 | 63.29 | 44.57 | 44.57 | 44.70 | — |
| Baseline | 3 | 63.29 | 39.18 | 39.18 | 39.18 | — |
| Preview candidate | 1 | 63.94 | 18.47 | 18.47 | 18.47 | 186 ms |
| Preview candidate | 2 | 63.94 | 22.09 | 22.09 | 21.97 | 133 ms |
| Preview candidate | 3 | 63.94 | 13.60 | 13.60 | 13.60 | 421 ms |

All rows requested 1080p60 and encoded/decoded 471×415 with sender bandwidth limitation. The direct-peer transport chose the lower resolution. Native capture and decode observations are valid at those dimensions. The 1080p60 resolution gate, Web presentation, and production SFU gate remain open. The isolated pinned LiveKit room was started, but independent Windows ICE connectivity to the WSL fixture did not complete.

## Verified changes and boundaries

- The previous `FlutterFrameCapturer` busy-loop waited without a timeout, used unsafe cross-thread flag access and leaked the RGBA allocation. The candidate uses a synchronized first-frame latch, a two-second bounded wait and owned pixel storage. [Upstream Flutter-WebRTC PR 2185](https://github.com/flutter-webrtc/flutter-webrtc/pull/2185) independently documents the defect. Native CTest passed and all three real preview captures returned 784,413-byte PNGs. The preview change did not eliminate the low capture FPS.
- Windows now reports the actual linked source counter interval in the existing `captured_fps` API field when a fresh matching WebRTC interval exists. Missing, stale, ambiguous, reset and changed-source counters are omitted. Focused Dart tests exercise these cases.
- The pinned wrapper's frame loop synchronously captures a frame and then posts the next capture after another full requested period. The source-level cadence repair is under separate validation; the product SDK, actual motion FPS and production path still need the before/after gate. See the [pinned wrapper implementation](https://github.com/webrtc-sdk/libwebrtc-wrapper/blob/4515f9ccdca75e2454e204f326f1d7129cad678e/src/rtc_desktop_capturer_impl.cc).
- Native physical repeat at actual 1080p60, 720p30, profile transition/resize/stop/restart, independent Web presentation, and production acceptance: NOT_RUN/BLOCKED. Issue #1012 stays open.

## Native local checks

- Focused Flutter source FPS, report, interval, generation and API checks: 13 tests PASS. Scoped `flutter analyze --no-pub`: PASS.
- Native MSVC `frame_capture_latch_test`: 1/1 PASS. Windows debug integration target: build PASS.

Receipt digests (raw local outputs):

- `baseline-direct-window-1080p60.json` SHA-256 `422d7e8fcf8cd478c0cc2d1cfb43fd8991f848abd47bac1f1b0c6e34690eae49`
- `baseline-direct-window-1080p60-painted.csv` SHA-256 `4f49c7692322de57a3cbe313867d13969a25160dca0aa6095f40983d4e32a2b7`
- `candidate-preview-direct-window-1080p60.json` SHA-256 `6fb220ee14188418134e553a84707374ba1836880dd4b5662a469d7c3497b847`
- `candidate-preview-direct-window-1080p60-painted.csv` SHA-256 `354760313189a4cf4cd64ffa1747055f6300d368271b3293683d5446571c1fe9`
