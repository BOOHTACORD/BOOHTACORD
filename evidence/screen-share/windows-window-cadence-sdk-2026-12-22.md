# Windows window-capture cadence SDK РІР‚вЂќ 2026-12-22 local acceptance

Issue [#1012](https://github.com/BOOHTACORD/BOOHTACORD/issues/1012). Initial production reference `4763d0f5f0c9b5c5e1d8a4d91eb117571d5775b3`. Diagnostic native client changes were tested separately from the SDK selection in #1013. The A/B runtime byte comparison verified that only `libwebrtc.dll` differed; the identical native executable and synthetic source processes were used for each pair.

## SDK provenance

- Upstream [wrapper revision](https://github.com/webrtc-sdk/libwebrtc-wrapper/tree/4515f9ccdca75e2454e204f326f1d7129cad678e) `4515f9ccdca75e2454e204f326f1d7129cad678e`, core `a545de45259b47dfac5f3635863e47cb601f1bb2` and depot_tools `45a373a86b62e9e1f2ddb851e93307b582945a7d`.
- The Windows window-capture loop now subtracts synchronous processing time from the requested frame period, scheduling no overdue backlog. Other capture types retain their prior schedule. Original upstream wrapper's full-delay call after synchronous capture is the defect repaired here.
- Source patch SHA-256 `9e0b6e12dc06f0ee85cf7b4f64b3392360a9402bc82dfee3ce63944a2899628e`. Reviewed core diff SHA-256 `542330f5f516c2db767624cee9f99f9e9f26d17f71230f9d119c98c5adf7f815`.
- Previous SDK DLL `5c9c21dd84091f6d2ca826201bc8e9226e17c0b336f08be634331745584fbb44`, candidate DLL `3c44987a7e02fc436ebaddce38bc5054fe54c5dff68daae86532212fc5e9c823`, archive `7c64f77e290d1b42588a96df4f1623885b75f8fe2403e711ddbe77ecb23a3f1d`.
- Windows x64 build PASS; dedicated cadence MSVC CTest 1/1 PASS; wrapper C++ API suite 22/22 PASS. No arm64 or Linux SDK change.

## Native and independent Web measurements

The user approved two synthetic local windows. The separate WinForms source's `OnPaint` counts actual paints, roughly 63РІР‚вЂњ64 FPS. The isolated Windows LiveKit 1.13.7 official release archive was verified against SHA-256 `e539e7d2f75807b9c9202cd2a0bf2cb3d52fc4c52978a6953e0f47bc339fe77f`. Signaling was restricted to 127.0.0.1 and media to the host's private Hyper-V Default Switch address, verified by bound-socket inspection. No production room was used. The production-shaped scene set the Windows process DPI-aware and form outer size to 1256Р“вЂ”1077 instead of using the DPI-unaware client size.

All rows requested 1080p60. Each measurement window lasted 8 seconds, with a preceding warm-up. The receiver dimensions and quality limitation are from actual WebRTC counters.

| Scenario | Variant | Captured / encoded / native decoded FPS (3 intervals) | Final actual dimensions | Final limitation |
|---|---|---|---|---|
| High-DPI bigger window | Old | 26.84/26.84/26.71; 28.10/28.10/28.10; 29.47/29.34/29.34 | 1886Р“вЂ”1663 | none |
| High-DPI bigger window | Patched | 44.71/44.71/44.84; 39.47/39.47/38.97; 34.84/34.84/34.96 | 1886Р“вЂ”1663 | none |
| Production-shaped DPI-aware window | Old | 50.45/50.45/50.45; 49.33/49.33/49.33; 51.59/51.72/51.59 | 1238Р“вЂ”1068 | none |
| Production-shaped DPI-aware window | Patched | 58.46/58.46/58.46; 58.46/58.46/58.34; 57.96/57.96/57.96 | 1238Р“вЂ”1068 | none |
| Production-shaped, concurrent local checks | Patched | 39.09/39.09/39.09; 39.96/39.84/39.46; 44.08/44.08/43.96 | 1238Р“вЂ”1068 | none |
| Production-shaped, independent Web peer | Patched | 56.46/56.46/56.46; 55.71/55.71/55.46; 54.83/54.83/54.96 | 1238Р“вЂ”1068 | none |

The Windows DPI-aware A/B raised the stable production-shaped full-size samples from about 49РІР‚вЂњ52 to about 58 FPS. The higher-pixel-density case improved but remains below 50 FPS, and a separate repeat under concurrent local checks also fell below the target. Those remaining scenarios stay open in #1012.

A separate headed Chromium browser, using package-lock-pinned LiveKit JS 2.22.3 and Playwright core 1.63.0, joined the private room independently. The attached video element's `requestVideoFrameCallback.presentedFrames` deltas measured these three intervals:

| Interval | Browser-presented FPS | Actual dimensions |
|---|---:|---|
| 1 | 54.58 | 619Р“вЂ”534 |
| 2 | 53.82 | 1238Р“вЂ”1068 |
| 3 | 53.70 | 1238Р“вЂ”1068 |

Browser presentation at the source's full fitted size passed the РІвЂ°Тђ50 FPS target in the two steady intervals. This is native SDK + local SFU + real browser presentation proof; full product Web UI and exact production-installed candidate release acceptance are still open. Full-size high-DPI performance and sustained repeat under contention also remain open. Local fixtures were cleaned up. No production deployment was requested or performed by this test.

## Actual profile publication and transitions

The normal Windows application and integration test executable both rebuilt through the new CMake x64 pin and import library, with the candidate DLL SHA-256 verified from each resulting runtime. The QA SFU path now uses `resolveScreenPublishDimensions` and the normal `NativeScreenShareDriver`, just like the product's capture/publish boundary. This corrects the earlier uncontrolled high-DPI source encoding geometry.

| Profile / variant | Captured / encoded / native decoded FPS | Last actual dimensions | Last limitation |
|---|---|---|---|
| 1080p60 high-DPI / old | 30.09/30.09/30.22; 24.11/24.23/24.11; 20.86/20.86/20.86 | 1216Г—1072 | none |
| 1080p60 high-DPI / patched | 39.22/39.22/39.35; 33.97/33.97/33.97; 29.22/29.22/29.22 | 1216Г—1072 | none |

The remaining high-DPI gap occurs upstream of encoding even when the real profile dimension limit is used. It stays open in #1012.

With the same patched SDK and production-shaped source, the 720p sequence 15в†’30в†’60в†’15 completed every native screen restart with `room_connected=true`. Native receiver decoded 8.87, 18.72, 50.19 and 13.36 FPS respectively; the latter three dimensions were 830Г—716. Lifecycle PASS, target cadence at the two lower settings remains below ceiling in this run. No screen audio or voice physical assertion is made.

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

## Final R2 SDK — capture thread scheduling under load

The prior r1 results above are preserved for comparison. Stage profiling of the larger WGC source located long synchronous loop intervals even when map/CPU copy and conversion were short. A dedicated WGC capture thread was then matched to the conventional WebRTC video worker priority, Windows `THREAD_PRIORITY_ABOVE_NORMAL`; a failed request logs a warning while existing scheduling continues. Audio priority remains higher in WebRTC's scheduler. This is scoped to the confirmed WGC window path. [Windows thread priority documentation](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-setthreadpriority).

R2 upstream source and original core patch diff revisions are unchanged. Final wrapper patch SHA-256 `6a4fb32290ed5d5917fe22dea84a96f990aa571429f23684002f943f8de3d9db`; archive SHA-256 `2ba6e0c4121c417de3a53bbd00eb598f21d85d207a4b26c5668e0f0a26d31449`; DLL SHA-256 `9d0c000028752c1d5e44016d52bc956919f8ad49566a8a499d61a6c6a334533f`. Final R2 build, dedicated cadence CTest 1/1 and wrapper C++ suite 22/22 PASS.

Two experimental priority-only runs on the high-DPI source yielded steady Web presentation 53.60/51.83 FPS and 42.25/50.34 FPS (second run had one below-target interval). The exact final R2 artifact includes the same scheduling behavior with failure reporting; the following local acceptance measurements used only that artifact and the same product geometry path.

| Scenario | Native source / encoded / decoded FPS (3 intervals) | Independent Web presented FPS | Final actual dimensions |
|---|---|---|---|
| High-DPI bigger window | 58.58/58.58/58.58; 58.57/58.70/58.57; 58.32/58.32/58.32 | 58.57 / 58.51 / 58.51 | 1216×1072 |
| Production-shaped DPI-aware window | 58.57/58.57/58.57; 58.59/58.71/58.46; 58.46/58.58/58.46 | 58.51 / 58.44 / 58.44 | 1238×1068 |

The final candidate met the ≥50 FPS target at the full profile-constrained dimensions in both local isolated cases. The final 720p15→30→60→15 sequence decoded 14.99, 29.36, 58.46 and 14.86 FPS with all restarts completed and the room connected throughout; steady dimensions 830×716. The product Web UI, real speech/screen audio, sustained concurrent workload and exact production-installed client remain separate acceptance gates. Earlier variable results remain recorded, so these isolated tests do not establish unconditional 60 FPS.

R2 raw receipt identity:

- `highdpi-priority-experiment-web.json` SHA-256 `4009c32281eaaba52b6c529408c3603b56b9e32a7f15e1c86c0ab1cf93e92205`.
- `highdpi-priority-experiment-web-web.json` SHA-256 `648743f05ee4104f76d662f6dc1288b42845b579dcee47d9bfd3174f45189727`.
- `highdpi-priority-experiment-web-repeat.json` SHA-256 `c0888c3cbaf50afd4160429d44e08c1255e4a65a3fa4f83f5607ff5bb47c3954`.
- `highdpi-priority-experiment-web-repeat-web.json` SHA-256 `2e8611a44ff31cc5d57f2bd365953115131e8272ed9a96393e854c13cfba4f9e`.
- `final-r2-highdpi-web.json` SHA-256 `424929e75fdf0abeade7f5df8432a17b09c8bef6a8e4b1973fb8216707a7ae94`.
- `final-r2-highdpi-web-web.json` SHA-256 `d342c358bd67e2051e0f3c02030c30f59f23c2bc51c0bcca58f24fdcfd93f199`.
- `final-r2-physical-web.json` SHA-256 `3381825e781864c72d41e66f03bf15853e7a3dd23750b23ae2154a4840ac66ce`.
- `final-r2-physical-web-web.json` SHA-256 `d237081643b35af9a110cd8a05f74cc431037a78ccaa013d75af0e7fd5ad1c36`.
- `final-r2-720p-transition.json` SHA-256 `f4644527ad267665f1ed3c34effd357cf043d2645af499594739408840f3edd5`.
