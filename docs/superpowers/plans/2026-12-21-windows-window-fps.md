# Windows window capture FPS — implementation plan

**Goal** — resolve the user-observed 5–15 FPS episodes at requested 1080p60 using an isolated, reproducible Windows window capture and independent receiver; preserve published media semantics and measure actual capture, encode, and receiver delivery.

**Architecture** — existing Flutter ScreenShareMetricsController and the pinned native flutter_webrtc SDK are the first route. Add measured source-frame telemetry from the selected outbound RTP stream's linked media-source report, and use the existing server captured_fps field. The before/after gate is an actual Windows capture at 1080p60 against an owned LiveKit room, not just a unit test.

**Tech stack** — Flutter/Dart, native Windows WebRTC C++ SDK, LiveKit 1.13.7, Prometheus/Tempo. Tracking [#1012](https://github.com/BOOHTACORD/BOOHTACORD/issues/1012), QA #664.

## 1. Baseline and reproduction

- [x] Record production exact source 4763d0f5f0c9b5c5e1d8a4d91eb117571d5775b3, window 1256×1077, target 1080p60, sender 5–53 FPS and Web presented 7.5–45 FPS. User confirms individual window source.
- [x] Use a private synthetic moving window, existing `clients/flutter/integration_test/windows_screen_fps` entrypoint and loopback pinned LiveKit. Record the SDK digest, actual dimensions, sender media-source/encoded counters and independent receiver decoded counters. Direct-peer reproduction PASS; isolated LiveKit ICE acceptance BLOCKED.
- [x] Extend the probe for a reproducible 1080p60 window and a visible high-motion/mixed-motion scene if the current 720p harness cannot reproduce the behavior. Record three fixed 8–20s measurement windows; compare only same content/profile and same receiver.

## 2. Source-frame measurement (first implementation packet)

- [x] Red tests in `clients/flutter/test/screen_share_captured_fps_test.dart`: selected outbound mediaSourceId binds exactly one video media-source report; source frame counter/RTC timestamp delta, zero frames, stale/repeated sample, counter reset, missing link, source replacement, unrelated outbound layer, invalid values and range.
- [x] Add a responsibility-focused sampler in `clients/flutter/lib/src/features/screen/metrics/captured_fps.dart`. The output is interval-measured captured_fps, never the configured target; use the selected RTP source and clear baseline for source discontinuity/track restart. An unavailable source produces no captured_fps.
- [x] Integrate with `metrics/sample.dart` and `metrics/stats_poller.dart`, reusing the existing report freshness and generation lifecycle. Only emit captured_fps when the corresponding RTC interval is valid. Existing server `contracts/openapi.yaml` captured_fps and backend report validation already accept this numeric field with stats_source=webrtc_interval and stats_window_ms.
- [ ] Run focused Dart tests, analyzer and server capture measurement route (plus native Contracts before commit). Confirm actual Windows SDK reports source counters or document the exact gap; use native frame sink/capture counter only if the existing RTC report cannot measure captured frames.

## 3. Diagnose and fix the actual limiting edge

- [x] Fix the desktop preview unbounded busy-wait, unsafe first-frame handoff and RGBA leak; prove bounded native capture with a focused C++ test and actual preview smoke.
- [ ] Build the patched pinned Windows x64 WebRTC SDK; compare the old and new DLL on the same synthetic scene and then pin the verified immutable release artifact. Preserve the existing arm64 and display capture path.

- [x] Compare measured source vs framesEncoded vs remote framesDecoded. If source falls at the same time as encode, investigate `clients/flutter/packages/flutter_webrtc/common/cpp/include/screen_capture/desktop_factory.h` and `common/cpp/src/flutter_screen_capture.cc`, WGC/fallback, capture frame scheduling and source content cadence. If source stays high, investigate sender RTC layer selection/encoding in `metrics/livekit_layers.dart`, `rollout/publish_plan.dart` and vendor LiveKit track options.
- [ ] Add a targeted failing test for the confirmed defect, implement the smallest behavior correction in its owning leaf. Preserve visible capture border, selected window, voice, screen audio, lifecycle and quality settings. Do not equate capture profile 60 with measured FPS, or artificially repeat stale frames.
- [ ] Re-run identical controlled scene three times. Target at least 50 encoded/decoded FPS at requested 60 in sustained motion under available host/network headroom, with no recurring 10–15 FPS windows. Report actual frame progress, resolution, drops and latency. Static content has separate expected cadence.

## 4. Regression and delivery

- [ ] Prove 720p30, 1080p60, profile 30↔60, window resize, stop/restart and independent Web viewer; record physical presentation separately from decoding. If any fixture/device is unavailable, keep its gate open explicitly.
- [ ] Register/update nearest QA feature decision as applicable and run native Dart/C++/Windows plus project-owned real-stack checks. Inspect evidence and exact candidate tree, run preflight and mandatory hosted CI.
- [ ] Publish verified product fix and merge only after required checks. Production deployment and physical installed version acceptance remain separate approval/gates.

Baseline evidence: `evidence/screen-share/windows-window-fps-2026-12-21.md` and local .out/current-windows-stream-report.md from 21.12.2026 and repository `evidence/screen-share/windows-fps-2026-11-24.md`, `evidence/architecture/issue880-electron-windows-2026-12-16.md`. These historical runs establish the prior test design; current source must be measured again.
