# Windows window-capture cadence SDK вЂ” 2026-12-22 local acceptance

Issue [#1012](https://github.com/BOOHTACORD/BOOHTACORD/issues/1012). Initial production reference `4763d0f5f0c9b5c5e1d8a4d91eb117571d5775b3`. Diagnostic native client changes were tested separately from the SDK selection in #1013. The A/B runtime byte comparison verified that only `libwebrtc.dll` differed; the identical native executable and synthetic source processes were used for each pair.

## SDK provenance

- Upstream [wrapper revision](https://github.com/webrtc-sdk/libwebrtc-wrapper/tree/4515f9ccdca75e2454e204f326f1d7129cad678e) `4515f9ccdca75e2454e204f326f1d7129cad678e`, core `a545de45259b47dfac5f3635863e47cb601f1bb2` and depot_tools `45a373a86b62e9e1f2ddb851e93307b582945a7d`.
- The Windows window-capture loop now subtracts synchronous processing time from the requested frame period, scheduling no overdue backlog. Other capture types retain their prior schedule. Original upstream wrapper's full-delay call after synchronous capture is the defect repaired here.
- Source patch SHA-256 `9e0b6e12dc06f0ee85cf7b4f64b3392360a9402bc82dfee3ce63944a2899628e`. Reviewed core diff SHA-256 `542330f5f516c2db767624cee9f99f9e9f26d17f71230f9d119c98c5adf7f815`.
- Previous SDK DLL `5c9c21dd84091f6d2ca826201bc8e9226e17c0b336f08be634331745584fbb44`, candidate DLL `3c44987a7e02fc436ebaddce38bc5054fe54c5dff68daae86532212fc5e9c823`, archive `7c64f77e290d1b42588a96df4f1623885b75f8fe2403e711ddbe77ecb23a3f1d`.
- Windows x64 build PASS; dedicated cadence MSVC CTest 1/1 PASS; wrapper C++ API suite 22/22 PASS. No arm64 or Linux SDK change.

## Native and independent Web measurements

The user approved two synthetic local windows. The separate WinForms source's `OnPaint` counts actual paints, roughly 63вЂ“64 FPS. The isolated Windows LiveKit 1.13.7 official release archive was verified against SHA-256 `e539e7d2f75807b9c9202cd2a0bf2cb3d52fc4c52978a6953e0f47bc339fe77f`. Signaling was restricted to 127.0.0.1 and media to the host's private Hyper-V Default Switch address, verified by bound-socket inspection. No production room was used. The production-shaped scene set the Windows process DPI-aware and form outer size to 1256Г—1077 instead of using the DPI-unaware client size.

All rows requested 1080p60. Each measurement window lasted 8 seconds, with a preceding warm-up. The receiver dimensions and quality limitation are from actual WebRTC counters.

| Scenario | Variant | Captured / encoded / native decoded FPS (3 intervals) | Final actual dimensions | Final limitation |
|---|---|---|---|---|
| High-DPI bigger window | Old | 26.84/26.84/26.71; 28.10/28.10/28.10; 29.47/29.34/29.34 | 1886Г—1663 | none |
| High-DPI bigger window | Patched | 44.71/44.71/44.84; 39.47/39.47/38.97; 34.84/34.84/34.96 | 1886Г—1663 | none |
| Production-shaped DPI-aware window | Old | 50.45/50.45/50.45; 49.33/49.33/49.33; 51.59/51.72/51.59 | 1238Г—1068 | none |
| Production-shaped DPI-aware window | Patched | 58.46/58.46/58.46; 58.46/58.46/58.34; 57.96/57.96/57.96 | 1238Г—1068 | none |
| Production-shaped, concurrent local checks | Patched | 39.09/39.09/39.09; 39.96/39.84/39.46; 44.08/44.08/43.96 | 1238Г—1068 | none |
| Production-shaped, independent Web peer | Patched | 56.46/56.46/56.46; 55.71/55.71/55.46; 54.83/54.83/54.96 | 1238Г—1068 | none |

The Windows DPI-aware A/B raised the stable production-shaped full-size samples from about 49вЂ“52 to about 58 FPS. The higher-pixel-density case improved but remains below 50 FPS, and a separate repeat under concurrent local checks also fell below the target. Those remaining scenarios stay open in #1012.

A separate headed Chromium browser, using package-lock-pinned LiveKit JS 2.22.3 and Playwright core 1.63.0, joined the private room independently. The attached video element's `requestVideoFrameCallback.presentedFrames` deltas measured these three intervals:

| Interval | Browser-presented FPS | Actual dimensions |
|---|---:|---|
| 1 | 54.58 | 619Г—534 |
| 2 | 53.82 | 1238Г—1068 |
| 3 | 53.70 | 1238Г—1068 |

Browser presentation at the source's full fitted size passed the в‰Ґ50 FPS target in the two steady intervals. This is native SDK + local SFU + real browser presentation proof; full product Web UI and exact production-installed candidate release acceptance are still open. Full-size high-DPI performance and sustained repeat under contention also remain open. Local fixtures were cleaned up. No production deployment was requested or performed by this test.

## Actual profile publication and transitions

The normal Windows application and integration test executable both rebuilt through the new CMake x64 pin and import library, with the candidate DLL SHA-256 verified from each resulting runtime. The QA SFU path now uses `resolveScreenPublishDimensions` and the normal `NativeScreenShareDriver`, just like the product's capture/publish boundary. This corrects the earlier uncontrolled high-DPI source encoding geometry.

| Profile / variant | Captured / encoded / native decoded FPS | Last actual dimensions | Last limitation |
|---|---|---|---|
| 1080p60 high-DPI / old | 30.09/30.09/30.22; 24.11/24.23/24.11; 20.86/20.86/20.86 | 1216×1072 | none |
| 1080p60 high-DPI / patched | 39.22/39.22/39.35; 33.97/33.97/33.97; 29.22/29.22/29.22 | 1216×1072 | none |

The remaining high-DPI gap occurs upstream of encoding even when the real profile dimension limit is used. It stays open in #1012.

With the same patched SDK and production-shaped source, the 720p sequence 15→30→60→15 completed every native screen restart with `room_connected=true`. Native receiver decoded 8.87, 18.72, 50.19 and 13.36 FPS respectively; the latter three dimensions were 830×716. Lifecycle PASS, target cadence at the two lower settings remains below ceiling in this run. No screen audio or voice physical assertion is made.

## Local raw receipt identity

- `cadence-ab-old-sfu.json` SHA-256 `f5fb45fa05a94e8dd616fdb3a6c7b51b2fdb126e44a94c07643a6994fc809bb9`.
- `cadence-ab-patched-sfu.json` SHA-256 `c7377e4808f2e89e78c073c5ed88aa94d82f8772f6e483e8b898789830cd0696`.
- `cadence-ab-old-physical-sfu.json` SHA-256 `59f18e0bb47f518d8117b2897aeef44168d5df9ff171c33e09780da8b4e2d9f7`.
- `cadence-ab-patched-physical-sfu.json` SHA-256 `73c83f4bbbea640c21f0afa73f9d517210afa6e8a30aa6d3697076da17178fae`.
- `cadence-patched-physical-web-sfu.json` SHA-256 `dfd8d8f84fa9a64a2cc0292c427889c62c133c9d1ed498f66ea963719badd60f`.
- `cadence-patched-physical-web-sfu-retry.json` SHA-256 `74e5af13239fc4fd480784199c231fa035b927eb37924545f776f676c6e363e0`.
- `cadence-patched-physical-web-sfu-retry-web.json` SHA-256 `8284988cd5411ad6f1a76f33c6a207caa51aa4876f7762fb15fbdd99d0192722`.
- `real-profile-highdpi-old-sfu.json` SHA-256 `c9f8342159a33ed5d45854185e104c35ecb26232d72729e186d4515dceaacc1a`.
- `real-profile-highdpi-patched-sfu.json` SHA-256 `75a4c39f75bb5076178bb8f9c532ba778b1ab5602d4f46921a743fd833be1458`.
- `real-profile-patched-720p-transition.json` SHA-256 `b18f2d5bcb361479dd79ed23a14648cec96b0f86b80c0c7a93e1e04346a42e08`.
