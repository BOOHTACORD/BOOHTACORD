# Electron Windows comparative PoC implementation plan

**Goal:** complete #880 with a reproducible Windows candidate, a measured Flutter
comparison and an explicit research decision; merge the research, not a client migration.

**Architecture:** an opt-in shell loads the unchanged Vue application from an
owned HTTPS API/LiveKit fixture. The shell owns only its profile, permission and
capture adapters. Existing Flutter controllers and existing owned QA fixtures
provide the baseline. No production installer, catalogue or update identity changes.

**Tech stack:** repository Node24.18.0, Vue/LiveKit lockfile, Flutter3.47.7,
Electron45.7.0 (exact npm pin), Windows11, existing Go/PostgreSQL/LiveKit fixtures.

Execution is inline under the owner's implementation/merge instruction. The
optional subagent execution choice is not a permission gate.

## Packet 1: baseline and criteria, before measurements

- [ ] Record source `c8c08a3316871a5e8d8e4eaa4409378468e34d5e`, Windows build,
  CPU/GPU/driver/display, toolchains and installed Flutter1.0.61+97 hashes.
- [ ] Freeze the paired profile: sequential clients on this PC and the same
  owned API/SFU, two accounts in a populated channel; default listener/muted,
  motion window and screen at1080p60,30s resource windows and20s decoded-frame
  samples after5s warmup. A60FPS request is not a60FPS measurement.
- [ ] Resource observations use process-tree working set/private bytes and CPU
  deltas normalized by logical CPUs, exclude build tools/fixture/receiver and
  state that summed working sets can count shared pages more than once.
- [ ] Screen PASS requires an independently receiving real track and advancing
  decoded frames.1080p60 readiness requires measured dimensions and >=50FPS;
  lower rates are retained, not relabelled. Acoustic quality requires a physical
  check; synthetic RTP/PCM is labelled separately and cannot close that gate.
- [ ] Freeze short network outage10s, API/SFU restarts10s, explicit Leave/logout
  cancellation and deny/revoke controls. No late media may appear for10s after
  cancellation. Existing client recovery/ACL policies are reused.
- [ ] Predeclare research decision: GO needs every mandatory media/security/
  background/device/release scenario supported by applicable evidence. Missing
  essential evidence or a demonstrated semantic mismatch means NO-GO for a
  production migration, with specific follow-up costs. It does not mean Electron
  is intrinsically incapable of the feature.

## Packet 2: isolated shell and meaningful negative controls

Files: `tools/research/electron_windows/{package.json,package-lock.json,main.cjs,
policy.cjs,profile.cjs,capture.cjs,package.cjs,policy.test.cjs}`.

- [ ] Before implementation, write actual Node tests rejecting remote/HTTP/
  credential-bearing origins, profile escapes/unknown directories, arbitrary
  permissions, camera requests, subframes and gesture-free display capture.
  Run `node --test tools/research/electron_windows/policy.test.cjs`; retain RED.
- [ ] Implement sandbox/contextIsolation=true, nodeIntegration/webviewTag=false,
  no preload, no renderer IPC, denied popups/navigation/downloads, exact local
  TLS certificate pin and explicit audio/source permission dialogs.
- [ ] Use separate application ID/name/profile marker. Never use Flutter's data
  directory. No updater is enabled. Reopen the same PoC profile to test its
  session persistence without touching the production client.
- [ ] Window capture with system loopback must be explicitly labelled system
  audio; it cannot pass a per-application isolation test. Do not silently use
  loopbackWithMute or change Windows/user volume.
- [ ] Install the exact lock with `npm ci --prefix tools/research/electron_windows`;
  run Node tests again and package with `npm --prefix tools/research/electron_windows run package`.

## Packet 3: actual comparison and report

Files: `tools/qa/electron_windows/`, a Flutter integration-test entrypoint and
driver, `evidence/architecture/issue880-electron-windows-2026-12-16.md`.

- [ ] Reuse existing fixture ownership/TLS pinning and the actual Vue build;
  add no API bypass. Use synthetic accounts/content and avoid recording private
  speech, messages, source titles, tokens or user desktop screenshots.
- [ ] Run baseline first, then candidate on the frozen profile. Retain source,
  binary/runtime hashes, exact commands, measurements, cleanup and observations.
- [ ] Exercise cookie/Origin/CSRF/ACL, network/restart/terminal transitions,
  real window/screen track delivery and foreground/background PTT where available.
  Inspect original synthetic screenshots. Record failures and missing physical
  mic/echo/device/long-call/installed-update evidence explicitly.
- [ ] Measure reused source versus shell/adapters/tests and identify the remaining
  native PTT, process-audio, update/signing and platform-maintenance obligations.

## Packet 4: decision and delivery

Files: `docs/adr/ADR-035-electron-windows-research.md`, evidence and relevant QA guide.

- [ ] Write the ADR from observed results, including transition/rollback and
  explicit GO/NO-GO scope. A research NO-GO is a completed decision, not a claim
  that missing media acceptance passed.
- [ ] Run nearest Node/Python/Flutter checks and native Contracts; review source,
  evidence/lock companions and `python -m tools.ci.preflight.run --base origin/master`.
- [ ] Create the research PR, wait for required CI, compare the tested and merged
  trees, merge with the expected head, and update/close #880 against its research
  criteria. No production deployment or public candidate release is part of #880.

## Execution record

Available paired runtime work and the research decision are complete; see
`evidence/architecture/issue880-electron-windows-2026-12-16.md`. The result is
NO-GO for a production migration. Unperformed physical/foreground/distribution
properties remain NOT_RUN/BLOCKED, not successful gates. The PR/issue track CI,
merge and closure; the plan above is the original intended work, not a receipt
that all product properties passed.
