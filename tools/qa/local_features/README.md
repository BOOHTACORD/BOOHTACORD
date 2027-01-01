# Local feature acceptance: Web, Android, iOS

Scope: FV2-006, dependencies FV2-002/003/004/005. Actual backend/API and server-side ACL remain unchanged.

## Requirements by scenario

Use the repository toolchain versions and the dependencies of the selected target.
Set `JAVA_HOME`, `ANDROID_HOME`, `FLUTTER_ROOT` and `DOCKER_CONTEXT` for the
local installation before running [check.sh](check.sh). The script derives
`ANDROID_SDK_ROOT` from `ANDROID_HOME`. A real stack needs an isolated Docker
context with Compose. The iOS simulator requires macOS and Xcode.
The launcher prepends `$FLUTTER_ROOT/bin` to PATH. Check the chosen SDK with
`"$FLUTTER_ROOT/bin/flutter" --version` before starting. An absent executable
allows the shell to fall back to another Flutter installation on PATH.
In Git Bash, use native SDK variables such as `FLUTTER_ROOT='Q:/SDK/flutter'`.
The launcher converts drive letters for PATH. Check that `python3` runs Python.

An ordinary Android AOSP emulator covers local UI, navigation, permissions and
the isolated transport smoke. Real Android push also needs a Google Play services
image or a supported device, Firebase configuration and an authorized provider.
For end-to-end Apple push use a provisioned iPhone and APNs credentials.
Check actual audio routing, background capture and hardware performance on
physical devices separately from emulator results.

## Example workstation setup

The tested Apple Silicon configuration used Colima, OpenJDK 17, Android API 35
ARM64 and an iOS 27 simulator. Adapt the example paths and target identifiers to
your installation. These machine choices do not define minimum hardware.

```sh
brew install colima docker docker-compose openjdk@17
brew install --cask android-commandlinetools
colima start --profile boohtacord-qa --cpu 4 --memory 8 --disk 40 --vm-type vz --mount-type virtiofs
# Review/accept Google's licences before installing Android packages.
JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home sdkmanager --licenses
# Official Android CLI replaces sdkmanager; SDK licences remain required.
android --no-metrics --sdk=/opt/homebrew/share/android-commandlinetools sdk install system-images/android-35/default/arm64-v8a
android --no-metrics --sdk=/opt/homebrew/share/android-commandlinetools sdk install ndk/28.2.13676358
JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home avdmanager create avd -n BOOHTACORD_QA_API35 -k 'system-images;android-35;default;arm64-v8a' --device pixel_7
# Create once; reuse the resulting UUID. List available device/runtime identifiers first.
xcrun simctl list devicetypes
xcrun simctl list runtimes
xcrun simctl create 'BOOHTACORD QA iPhone' com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro com.apple.CoreSimulator.SimRuntime.iOS-27-0
```

`check.sh` sets the SDK/JDK/QA Docker context for its child processes; no shell-profile edits are needed. Create an Android AVD named `BOOHTACORD_QA…` and an iOS Simulator named `BOOHTACORD QA…`. The runner starts a stopped QA AVD without snapshots, and boots the dedicated iOS target. Runtime checks reject physical phones and unrelated emulators. Android uses temporary loopback reverses for HTTPS (4810) and SFU ICE/TCP (4881), removed after the run. Existing mappings are never overwritten. This enables a scoped emulator media path; it does not establish physical-device UDP/QoE acceptance. Mobile TLS accepts only the exact ephemeral certificate for localhost:4810 inside the integration-test entrypoint.

If the host-native LiveKit Egress image is unavailable or broken, set `BOOHTACORD_QA_EGRESS_PLATFORM=linux/amd64` for the run. Only Egress is emulated; the API build and other services keep the host-native platform.

## Each feature

```sh
./tools/qa/local_features/check.sh --feature voice --feature shell --base origin/master --real-stack
# Complete client unit suites, registered component scenarios and native smoke:
./tools/qa/local_features/check.sh --real-stack --full-unit
```

On Linux, `BOOHTACORD_QA_ISOLATE_BROWSER=1` runs each local browser component suite in its own network namespace with loopback enabled. This keeps unrelated host Docker network changes from disrupting its Vite requests. It requires permission to create a network namespace and the `unshare`, `ip`, and `sh` commands; an unavailable namespace fails the affected stage. The screen-profile suite uses an external local SFU and, like the real-stack stages, retains its existing network. The option does not skip tests or establish device acceptance.

Every run includes the complete Web/Flutter unit suites for selected platforms and authenticated desktop/mobile Web journeys (1440/393 logical px). Reports are under `.out/local-features/<timestamp>/index.html` with test logs, screenshot hashes and machine-readable status. Registration lives in `features.json`. A source change outside registered coverage fails with `--base`. Add focused behavioural tests and screenshots for each new scenario before changing its implementation. The registry selects existing suites; it is not proof that every state of a new feature is covered.

The report fingerprints the tracked working-tree diff and non-ignored untracked
files before and after the run. If those fingerprints differ, source stability
is BLOCKED; equal endpoint fingerprints do not prove that no temporary change
occurred during execution. Flutter unit or component-capture skips are BLOCKED.

Selected features may register additional `native_targets`. The runner executes
each registered target as a separate runtime stage after the standard smoke;
an unknown target is rejected. Full Flutter unit tests have a bounded 60-minute
budget, while other stages keep their 30-minute budget.
The Flutter unit stage records skipped-test counts and remains `BLOCKED` if any
tests are skipped or its successful summary is missing. Platform-specific tests
must be run and reported separately on the applicable host.

The Web layer runs Vite/production Vue components, keyboard/axe and responsive checks. `--real-stack` also runs the existing authenticated multi-client lifecycle against isolated PostgreSQL, Go API, Tempo and LiveKit. The portable proxy works with macOS Colima. Flutter captures render actual widgets with controlled fixture state; Android/iOS runtime currently checks real authentication, workspace rendering, profile/audio/admin panels and logout. Extend `integration_test/local_qa_test.dart` (or add feature-specific integration targets) for real channel, DM, upload, voice, capture-picker and reconnect scenarios. Media quality/capacity requires separate evidence; screenshots and emulator results do not close those gates.

The native runner also accepts `--platform windows --device windows` only with `--target integration_test/issue689_roster_test.dart` or `--target integration_test/startup_retry_test.dart`. It uses the same owned local API and the Windows Flutter runtime, but replaces preferences and secure storage with in-memory test implementations to avoid changing the user's settings or sessions. Windows Flutter reports no integration screenshot capability; this smoke does not establish visual, installed-release, secure-storage or media acceptance.

The default report remains `REVIEW_REQUIRED` until its images are visually inspected. Missing native/runtime runs are `BLOCKED`; failed commands are `FAIL`. A passing widget capture never counts as a passing device run. No fixture mocks access production and no production account is required.

## Visual review and comparison

Inspect every selected screen at native resolution. Check loading/empty/error/success/disabled states, text clipping, phone portrait/landscape, large text, IME, focus order and touch targets. Store review notes, including defects, alongside the run. Do not approve a reference containing pending spinners or nondeterministic times unless that state is explicitly the subject of the scenario.

```sh
python3 -m tools.qa.local_features.baseline approve --run .out/local-features/RUN --destination .out/local-features/baselines/REVIEW --note 'Reviewed selected screens; observations…'
python3 -m tools.qa.local_features.baseline compare --before .out/local-features/baselines/REVIEW --after .out/local-features/NEXT_RUN --output .out/local-features/comparison
```

Baselines are immutable directories. The comparison gallery shows Before/After and SAME/CHANGED/NEW/MISSING. Hash equality is an exact screenshot check; changed pixels need visual assessment. Do not blindly update references to make a check pass. Native screen-reader/system permission/media-picker and paired receiver checks remain separately named scenarios until tested.

## Reproducing a defect

Start with the [defect report](../../../.github/ISSUE_TEMPLATE/defect.md). Keep the current result, hypothesis, next step and blocking resource at the top. Append each failed, blocked or successful attempt below it. Assign one owner to the stateful area and use separate worktrees for concurrent work. Recheck the integrated revision.

For the [historical startup retry pilot](flutter-regression-pilot.md), use one test harness on both application revisions. For Web voice recovery, run the following from the repository root after installing the pinned Web dependencies and Chromium. Use a fresh output directory for every attempt.

```sh
python -m tools.product_map scenario-context --feature voice.long_recovery --format markdown
base=$(git rev-parse origin/master)
python -m tools.ci.select_changes.registry_advisory --base "$base" --source working --explain
python -m tools.ci.preflight.run --base "$base" --json
python -m tools.qa.local_features.doctor --plan web
python -m tools.qa.voice_recovery.run --smoke --output .out/recovery-attempt-01
```

Resolve any missing prerequisites from the doctor plan. The [preflight review](../../../docs/development/codex-ci-readiness.md) determines the required checks. Use the [registry advisory](../../../docs/development/registry-advisory.md) to locate focused tests. A pending manual preflight review can be completed once the checks have run.

An independent verifier should rerun the commands and compare the source identity, bundle digest and cleanup in `runtime.json` with the actual checkout and build. Confirm the original channel after 120 seconds offline, fresh PTT input before transmission, one lease after a lost reply and no late media after cancellation. This smoke uses two browser contexts and a synthetic microphone. Track the full outage matrix, physical audibility, installed clients and deployment separately.

Record elapsed time for setup, reproduction and the first relevant check. Count CI reruns by distinct run attempt for the same SHA and count a returned defect when the same invariant fails again after verification. Link existing run IDs and keep private logs in the owned output directory.

## Validation of the harness

```sh
python3 -m unittest tools.qa.local_features.test_policy tools.qa.local_features.test_baseline tools.qa.local_features.test_stack tools.qa.local_features.test_native tools.qa.local_features.test_doctor tools.qa.local_features.test_doctor_plan tools.qa.local_features.test_process
```

No scheduled task, production deployment or GitHub push is configured by this setup. Use this same checked-out source for feature work and its QA run.
