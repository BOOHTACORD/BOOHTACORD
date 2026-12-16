# ADR-035: Electron Windows research outcome (#880)

Status: research decision; no production migration authorization.
Date: 2026-12-16.

## Decision

**NO-GO for replacing the production Flutter Windows client with this PoC.**
Retain the opt-in experiment and its reproducible comparison. Do not add a
required Electron build or runtime dependency to Web, Flutter or release delivery.
This closes an architectural research question, not physical media/release gates.

The [evidence](../../evidence/architecture/issue880-electron-windows-2026-12-16.md)
separates delivered frames, controller state, resource observations, failures and
NOT_RUN properties. A requested profile is not a measured profile; a connected
listener is not an acoustic test.

## What the PoC reuses

The shell loads the existing Vue/TypeScript bundle, including the existing
session, ACL-facing requests and voice join/leave/recovery owners. No business
store or API/media implementation is copied into Electron. The source baseline
is `c8c08a3316871a5e8d8e4eaa4409378468e34d5e`.

734 tracked production Vue/TypeScript files (2,020,261 Windows working-tree bytes, excluding typed
spec/test files) are reused unchanged. This is a reuse inventory, not a claim
that all of those paths were exercised. **Zero production code is removed by
this research.** Flutter mobile and its shared maintenance remain necessary.

The new responsibilities are a Windows shell, exact-origin TLS trust, separate
profile lifetime, permission/source dialogs and private research packaging.
The shell contains no preload, renderer IPC, updater or replacement auth/voice
controller. Research QA and packaging are additional maintenance, not eliminated
duplication. Reproduction starts at the [research guide](../../tools/research/electron_windows/README.md).

## Why adoption is not justified

| Obligation | Remaining cost or limitation |
| --- | --- |
| Background hold-to-talk | The current Vue implementation consumes DOM keyboard events. The PoC has no native keydown/keyup adapter, release-on-blur/exit contract or background PTT acceptance. |
| Application-specific audio | The implemented native capture adapter offers no sound or explicitly labelled system loopback. System loopback does not establish isolation of a selected application's sound. |
| Acoustics and devices | Physical microphone, music/game mixing, AEC/AGC, volumes, echo/feedback, device switching and hotplug remain unproven. |
| Recovery and terminal actions | Available controller/restart observations are retained. They do not replace independent post-recovery media, revoke/kick/ban, cancellation and logout/login acceptance. |
| Stability and resources | Short samples and a Debug Flutter QA entrypoint cannot establish release performance or long-call stability. Failed minimized runs stay failed. |
| Distribution | No installed candidate, signed update, account/settings migration or rollback installation has been accepted. Payload hashes are not a publisher signature. |
| Security updates | A pinned Electron/Chromium runtime adds an upgrade, Windows permission, capture, device and installer regression obligation on each relevant update. |

Electron documents system loopback audio on Windows; the source picker cannot
turn that into process isolation. See [desktop capture](https://www.electronjs.org/docs/latest/api/desktop-capturer)
and [session display-media options](https://www.electronjs.org/docs/latest/api/session#sessetdisplaymediarequesthandlerhandler-opts).
The [globalShortcut API](https://www.electronjs.org/docs/latest/api/global-shortcut)
provides shortcut activation callbacks; that alone does not implement a held-key
PTT lifetime with key release and cancellation. The [security guidance](https://www.electronjs.org/docs/latest/tutorial/security)
remains applicable to any later candidate.

These are concrete missing adapters and acceptance obligations, not a conclusion
that Electron is intrinsically unable to support them. The investigation does
not show that keeping a new Windows runtime plus Flutter mobile costs less than
maintaining the current clients.

## Conditions for another decision

A new owner-approved migration task must first establish release-to-release
comparison on a controlled Windows profile, actual audio/physical device and
background PTT acceptance, lifecycle/terminal cancellation, sustained calls and
installation/update/rollback. Set thresholds before collecting results. Native
capture, audio and input adapters must keep server ACL and the existing shared
voice owner; do not fork those policies into a desktop store.

A possible later pilot would use a separately signed application identity,
profile and opt-in delivery channel. Keep the existing Flutter installation and
its updater/catalog untouched. Roll back by closing/removing only the candidate
and reopening Flutter, with its own data intact; any settings transfer would
need a separately accepted, versioned and reversible contract. No server
migration, public release, macOS/mobile migration or production deployment is
part of #880 or this decision.
