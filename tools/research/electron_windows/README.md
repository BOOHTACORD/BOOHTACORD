# Electron Windows research #880

This opt-in experiment reuses the existing Vue bundle and API/SFU. It is not a
production client, migration, update channel or release. Read the issue880 plan
before measurements. Flutter mobile is retained.

## Preconditions

Windows11, the versions in `tools/toolchains.json`, Docker Desktop/Linux,
Visual Studio C++/Windows SDK, and an NTFS checkout/Flutter SDK (Flutter plugin
symlinks and PowerShell alternate streams do not work on exFAT). Use a dedicated
checkout; leave the installed Flutter profile untouched.

Build the existing Vue client with `VITE_PUBLIC_ORIGIN=https://localhost:4910`
and `SOURCE_REVISION` set to the source commit. Run `npm ci --ignore-scripts`
in `clients/web`, then `npm run build`. Install Playwright's pinned Chromium.

Restore the hash-pinned native updater SDK before the Flutter baseline:

```powershell
python -m tools.build.desktop_updater.sdk windows
```

Install and package the research shell separately:

```powershell
npm ci --prefix tools/research/electron_windows
node --test tools/research/electron_windows/policy.test.cjs tools/research/electron_windows/profile.test.cjs tools/research/electron_windows/capture.test.cjs tools/qa/electron_windows/resources.test.cjs
npm --prefix tools/research/electron_windows run package
```

Packaging requires a fresh `.out/electron880-package` and retains payload hashes.
Do not overwrite a measured artifact. The manifest's source revision is the base
checkout; for a dirty research tree retain hashes of every shell and QA source as
well. It is not a signed production provenance claim.

## Owned fixture and baseline first

In separate terminals at the repository root:

```powershell
python -m tools.qa.electron_windows.serve
node tools/qa/electron_windows/baseline_receiver.cjs
```

The fixture serves the unchanged Vue assets over HTTPS localhost4910 with the
existing API, database and LiveKit. `.out/defines880.json` contains synthetic
credentials, a local certificate pin and an authenticated fault-control token.
Never print, attach or commit that file. Fixture faults affect only label-owned
containers. Stop it by creating `.out/finish-fixture880`; `finally` removes only
its owned resources. It has a four-hour upper bound. Output directories must be
fresh before another whole run; preserve the previous evidence outside the next
run's paths rather than resetting it.

With `BOOHTACORD_NATIVE_CAPTURE_DIR` set to the `QA_880_OUTPUT` directory:

```powershell
flutter drive --no-pub --driver test_driver/issue880_baseline.dart --target integration_test/issue880_baseline_test.dart -d windows --dart-define-from-file <absolute-path-to-.out/defines880.json>
```

Run the Flutter command in `clients/flutter`. The baseline uses unchanged
production controllers with an independent QA entrypoint and in-memory session
storage, not the installed release profile. Label Debug observations as such;
do not infer release CPU superiority from Debug-versus-Chromium numbers.

The independent browser receives actual LiveKit screen tracks and samples
decoded frames, dimensions and elapsed time after warmup. A publishing flag or UI
screenshot does not prove delivery. The fullscreen moving canvas is synthetic;
no desktop image, private speech or media recording is retained.

Only after baseline completion:

```powershell
node tools/qa/electron_windows/candidate.cjs
```

The candidate uses its own appID and marked profile. TLS exceptions require the
exact fixture leaf pin. Renderer Node, preload, arbitrary IPC, popups, downloads,
foreign navigation, camera and arbitrary permissions remain disabled. Main-process
QA chooses only the synthetic OS capture source; this is not manual picker or
physical microphone acceptance. Whole-system loopback is explicitly labelled;
it is not per-application audio isolation. No Windows volume mutation is used.

Review raw reports, actual frames, original-resolution captures and failures.
Physical acoustics, hotplug, background keyup, long calls and an installed update
remain NOT_RUN unless actually exercised. Missing mandatory properties exclude a
GO migration decision. The ADR owns the research conclusion; this tool does not
turn a completed script into product acceptance.


The receiver uses inbound RTP `framesDecoded` and packet deltas; video-element
frame/drop counters do not stand in for decoder progress or physical presentation.
Before/after PNGs are saved only for the synthetic window, at the received frame
size. Keep full-desktop pixels and recordings out of retained outputs.

For an optional manual foreground experiment, pass `--scene-ready` after the
baseline executable argument, or run `candidate.cjs .out/defines880.json --scene-ready`.
The host prints each source phase. Activate and visually verify only the owned
synthetic scene, then create `<mode>-scene-ready` in the matching output directory.
Missing confirmation fails that experiment; it cannot establish a foreground PASS.
The automated default reports decoding, not foreground/physical presentation.

`--minimized` is a separate comparison variant, never an implicit change to the
foreground baseline. The native observer restores its owned window after sampling
so the Flutter test driver can receive frames. Do not treat a hung Debug window
as a completed run or as a production-release regression.

Fresh runs create synthetic fixture users. If debugging exhausts the real
registration limiter, stop and recreate the owned fixture, or explicitly configure
existing synthetic `QA_RECEIVER_LOGIN` / `QA_CANDIDATE_LOGIN` accounts. The optional
`QA_RECEIVER_TRANSFER=true` transfers only that owned observer account through the
normal API. It does not bypass an ACL or change production limits. Never point
these commands at a production deployment.
