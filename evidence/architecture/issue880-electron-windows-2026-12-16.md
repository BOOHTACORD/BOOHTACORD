# #880: Windows Flutter / Electron research evidence

Date: 2026-12-16. Decision: **NO-GO for production migration**; completed comparative research, not a production media/release PASS. See [ADR-035](../../docs/adr/ADR-035-electron-windows-research.md) and [machine-readable observations and hashes](issue880-electron-windows-2026-12-16.json).

## Fixed source and environment

- Source base: `c8c08a3316871a5e8d8e4eaa4409378468e34d5e`. The production Vue, API, Flutter controllers, vendor overrides, update catalogue and installers were not modified.
- Same Windows11 Pro26300 PC, i7-12700 /20 logical CPUs, RTX5080 driver32.0.16.2140 and UHD770 driver32.0.101.7085. WMI reports3840×2160 at119Hz; DPI-virtualized WinForms bounds were2560×1440.
- Sequential baseline first, then candidate on the same owned API/SFU instance, populated voice channel and synthetic moving-window input. API built from the source above; PostgreSQL17.6, existing fixture Redis7.4.12 and LiveKit1.13.7 digest `6fd3b7088874c4d119160dd688798dfec852bc014786d392caad15f6f63912a3`.
- Flutter3.47.7 /Dart3.13.5, app1.0.61+97 Debug, production controllers through an isolated QA entrypoint with in-memory cookie/preferences stores. This is not installed release-performance or update acceptance. The installed client remained running and untouched.
- Electron45.7.0 /Chromium156.0.8078.129 /embedded Node24.23.0, x64, unchanged Vue build. Separate appID `ru.boohtacord.electron880.research`, marked profile and no updater. Host Node24.18.0, Go1.26.4, Python3.12.10.
- [Criteria](../../docs/superpowers/plans/2026-12-16-issue880-electron-windows.md) preceded measurements: request1080p60,30s resource windows,20s receiver samples after5s warmup, independently received frames,>=50 decoded FPS for the requested60 profile, explicit unproven physical gates. No thresholds were lowered after results.

## Independent screen delivery

FPS below is **inbound WebRTC `framesDecoded` delta / actual elapsed seconds**, with positive received RTP packets and unchanged track generation. Video-element totals/dropped frames are separate diagnostics. The headless element was not physically presenting these frames: its dropped counter advanced as well. This is decoding evidence, not viewer rendering, scanout or perceived60FPS.

| Client / source | Decoded frames | Seconds | Decoded FPS | Size at final stats sample | Result |
| --- | ---: | ---: | ---: | --- | --- |
| Flutter / window | 654 | 20.055 | 32.61 | 2560×1440 | PASS receipt/decoding; requested1080p60 not accepted |
| Flutter / screen | 840 | 20.013 | 41.97 | 3840×2160 | PASS receipt/decoding; requested1080p60 not accepted |
| Electron / window-capture | 768 | 20.047 | 38.31 | 1920×1080 | PASS receipt/decoding; requested1080p60 not accepted |
| Electron / screen-capture | 722 | 20.018 | 36.07 | 1920×1080 | PASS receipt/decoding; requested1080p60 not accepted |

Window frames were inspected at their saved source resolutions. Flutter showed the blue synthetic scene, orange moving bar and counter11893 then14293; the saved sizes changed from1920×1080 to2560×1440. Electron showed the same scene with counter4692 then7096 at1920×1080. The frames were neither blank nor an unchanged placeholder. PNG hashes and dimensions are recorded in JSON; images stay in ignored local outputs. App UI captures showed two muted/listener participants, legible names and connected voice docks. They are UI observations, not acoustic proof.

Only the synthetic **window** frames were saved. Full-desktop images, speech and video recordings were not retained. The planned positive foreground-control experiment was BLOCKED: both Windows UI helpers reported `window ... no longer belongs to Chrome; current owner is Chrome`. Its barrier failed rather than being marked ready. Consequently foreground/full-desktop-motion acceptance remains NOT_RUN; desktop RTP progress above is not a controlled motion-performance claim.

## Scenario matrix

| Scenario | Flutter baseline | Electron candidate | Exact scope / limitation |
| --- | --- | --- | --- |
| Populated-channel connection | PASS | PASS | Real API admission and LiveKit connection, two listener/muted participants; no physical microphone |
| Window / screen RTP receipt and decoding | PASS | PASS | Independent SDK receiver, packet/decoder counters; synthetic window pixels inspected |
| Requested1080p60 acceptance | FAIL | FAIL | Measured decoder rates below the predeclared50FPS threshold; native output dimensions also exceeded1080p. Not a release regression diagnosis |
| Controller recovery after10s API/SFU stop | PASS | PASS | Same channel returned to connected/listener state. Candidate independent observer also rejoined; fresh acoustic media after recovery remains NOT_RUN |
| Explicit Leave; no return for10s | PASS | PASS | No active room/channel after the terminal action |
| Listener deafen / restore | NOT_RUN | PASS | Restored muted listener state; not microphone/PTT or physical-volume acceptance |
| Secure cookie / Origin / server ACL | Inherited unchanged native contract | PASS | Candidate secure HttpOnly SameSite=Lax cookie; authenticated foreign Origin403 and normal-member admin mutation403 |
| Renderer / profile / permission boundaries | Production code unchanged | PASS bounded checks | Native sandbox/context isolation enabled, renderer require/process absent, no preload/IPC/updater; unit negatives for origin/frame/gesture/profile/camera |
| Physical camera denial | NOT_RUN | NOT_RUN | Runtime had no device (`NotFoundError`); camera-deny policy is unit-tested, not a physical permission result |
| Restart same profile | NOT_RUN | PASS cookie only | Protected session endpoint200 after a fresh candidate process; installed account/settings migration or update not tested |
| Microphone + music/game, volumes, AEC/AGC, echo | NOT_RUN | NOT_RUN | No audibility, mixing, digital-loop or acoustic-quality claim |
| Background held PTT / mute / device hotplug | NOT_RUN | NOT_RUN | No native candidate keydown/keyup adapter or physical device acceptance |
| Short network loss, logout/login, cancel, revoke/kick/ban | NOT_RUN | NOT_RUN | API/SFU restart observations do not cover these terminal/network cases |
| Long call and installed update/rollback | NOT_RUN | NOT_RUN | Short QA process runs are not long-run or distribution proof |
| Minimized / foreground return | FAIL supplemental Debug run | NOT_RUN | Owned Debug baseline stopped responding during a minimized variant; production-release inference unproven. GUI owner-binding blocked a later foreground-control attempt |
| Selected-application audio isolation | NOT_RUN | FAIL capability scope | Candidate supports silent capture or explicit whole-system loopback, not arbitrary selected-process sound isolation |

## Resource observations

Each row is the final sample after at least30s, not an average, steady-state capacity or a peak. CPU is process CPU-time delta divided by elapsed time and20 logical CPUs. Working/private memory sums cover the owned client process tree; shared pages can be counted more than once, and CPU of new/restarted PIDs is not carried across identities. Existing background applications remained running. Debug-versus-Chromium and unequal delivered dimensions prevent a framework-efficiency conclusion.

| Client / interval | Seconds | CPU normalized % | Working set MiB sum | Private MiB sum | Processes |
| --- | ---: | ---: | ---: | ---: | ---: |
| flutter / voice | 30.827 | 0.231 | 442.4 | 594.0 | 1 |
| flutter / window | 30.528 | 5.804 | 1123.8 | 1343.8 | 1 |
| flutter / screen | 30.460 | 13.450 | 1670.8 | 1947.4 | 1 |
| electron / voice | 30.799 | 0.119 | 664.2 | 365.2 | 7 |
| electron / window | 31.115 | 5.215 | 947.3 | 654.3 | 7 |
| electron / screen | 31.047 | 4.270 | 1048.5 | 780.9 | 7 |

## Reproduction and corrections

The [guide](../../tools/research/electron_windows/README.md) contains build/fixture/baseline/candidate commands. Vue was built with `VITE_PUBLIC_ORIGIN=https://localhost:4910` and `SOURCE_REVISION` equal to the source base. The native baseline used `flutter drive --no-pub --driver test_driver/issue880_baseline.dart --target integration_test/issue880_baseline_test.dart -d windows --dart-define-from-file <private-defines-file>`; the candidate ran with `node tools/qa/electron_windows/candidate.cjs`. Both use the same owned HTTPS API/SFU.

Corrections retained before final measurements: exFAT SDK/checkout incompatibility was resolved with NTFS and the stock hash-pinned Velopack SDK; the Chrome title matcher accepts its own known suffix; Electron certificate pins accept canonical sha256/base64 and same-origin WSS; display permission delegates only the owned top frame to the gesture/source guard; serialized origin with a trailing slash is accepted without permitting another path/host. The driver explicitly enables Chromium sandboxing and reads cookies from the real partition. Source-selection audio defaults remain silent, not system-loopback masquerading as application audio.

Failed experiments were retained separately under ignored `.out/attempt*` and named outputs. Early video-element counters were replaced by actual decoder counters and negative controls; those early numbers are not the table above. Observer admission conflicts, registration429 after repeated setup, missing foreground confirmation and minimized-run failure were not converted to successful product gates. Final fresh-fixture baseline and candidate both completed.

## Source binding, checks and preservation

JSON binds the actual runner/Dart kernel/WebRTC/Flutter DLLs, official Electron executable, full research-manifest hash, source files, exact versions and inspected PNGs. The package manifest names the base Git revision plus payload hashes; it is not a clean-tree or publisher-signature assertion. The native kernel contains ephemeral QA defines and is deliberately not published. No credentials, account/channel IDs, private logs, media payloads or generated screenshots are committed.

Focused security/capture/profile/measurement/resource negatives run through the project-owned Python regression discovery without installing Electron in regular CI. Native Contracts and required hosted checks are tracked in the PR and preflight; this runtime record does not attest unexecuted CI. Production API/Web/Flutter sources, identities, catalogue and delivery remain unchanged; no deployment is part of the research. Owned fixture resources were shut down after the serial runs.

Local verification completed:18 focused Node cases, both Python wrappers, Dart
format check and the entire `python -m tools.ci.native.contracts` command in an
independent Linux clone with the same29-file research diff. The tools suite ran
2423 tests successfully (platform skips are recorded in JSON),
then DTO regeneration, contracts, traceability, workflow/SBOM, Compose and egress
checks completed with exit0. Python3.12.15, Node24.18.0, Go1.26.4 and Dart3.13.5
were used; local Java21 is disclosed separately from the hosted Java17 pin.
The earlier broad Windows run remains FAIL (14 failures/147 errors), attributable
to POSIX-only/tooling/environment assumptions; it was not waived into PASS.
No project test or verifier was weakened. Required hosted CI remains independent.
