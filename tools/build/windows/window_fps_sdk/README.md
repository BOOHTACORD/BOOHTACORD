# Windows x64 WebRTC window cadence SDK

Source and build identity are pinned in `recipe.json`. The patched wrapper schedules each Windows window capture relative to capture start, accounting for synchronous capture/conversion and avoiding a backlog after an overrun. The confirmed WGC window capture thread uses the same Windows priority as WebRTC video workers (`THREAD_PRIORITY_ABOVE_NORMAL`). A failed request retains its existing scheduling priority. Desktop display and non-Windows capture use their prior loop. The original SDK deployment artifacts lacked an independently recorded core revision; this recipe selects an explicit fork revision from the upstream release date.

## Build

Use a Windows x64 host with Visual Studio 2022 C++ BuildTools, Windows 10 SDK 10.0.26100.0 including Debugging Tools for Windows, pinned Python 3.12 and Git. Use a short isolated workspace path with enough disk space for WebRTC sources and build outputs. Follow the WebRTC depot_tools setup and check out the exact `core_revision`, `depot_revision`, `wrapper_revision`. Configure `.gclient` with the core URL `https://github.com/webrtc-sdk/webrtc.git@<core_revision>`, solution name `src`, `managed = False`, `target_os = ["win"]`. Clone wrapper and depot_tools into `wrapper` and `depot_tools`, respectively. Run `gclient sync`, including hooks, with `DEPOT_TOOLS_UPDATE=0` and `DEPOT_TOOLS_WIN_TOOLCHAIN=0`.

From the BOOHTACORD root:

```powershell
python -m tools.build.windows.window_fps_sdk.run --workspace Q:/isolated-webrtc --output Q:/isolated-result --jobs 10
```

The builder verifies source identities, exact wrapper patch and reviewed core patch diff, uses the pinned commit timestamp when the Chromium hook cannot identify the fork commit, builds the Windows DLL and wrapper tests, and runs the cadence regression plus wrapper C++ tests. It packages the headers, import library and DLL with SHA-256 provenance, refusing to overwrite an existing artifact. The immutable asset is selected only for Windows x64 via `libwebrtc_version.ini`; arm64 and Linux keep their prior SDKs. Local hardware/runtime coverage is in `evidence/screen-share/windows-window-cadence-sdk-2026-12-22.md`.
