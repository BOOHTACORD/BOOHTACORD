# Windows individual-window capture probe

Run in an interactive Windows session with no other window named `BOOHTACORD FPS PROBE` and the Flutter SDK selected by the repository. The scene and controller expose two synthetic windows. The controller takes three consecutive eight-second direct-peer measurements with three seconds of warm-up per measurement.

From `clients/flutter`, build the controller and the independent WinForms scene:

```powershell
flutter build windows --debug -t integration_test/windows_screen_fps/main.dart
New-Item -ItemType Directory -Force .out | Out-Null
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /out:.out\WindowsWindowFpsScene.exe integration_test\windows_screen_fps\WindowsWindowFpsScene.cs
```

In a fresh shell, set explicit, unused result paths and start the scene first:

```powershell
$results = (Resolve-Path .out).Path
$env:BOOHTACORD_FPS_WINDOW_1080_60 = '1'
$env:BOOHTACORD_FPS_PROBE_OUTPUT = Join-Path $results 'window-fps.json'
$env:BOOHTACORD_FPS_PREVIEW_DIRECTORY = $results
$scene = Start-Process .out\WindowsWindowFpsScene.exe -ArgumentList "`"$results\window-paints.csv`"" -PassThru
try {
    Start-Sleep -Seconds 2
    Start-Process build\windows\x64\runner\Debug\boohtacord_desktop.exe -Wait
    Get-Content $env:BOOHTACORD_FPS_PROBE_OUTPUT
} finally {
    if (-not $scene.HasExited) { Stop-Process -Id $scene.Id }
}
```

Inspect `status`, linked source-counter FPS, sender and receiver intervals and reported dimensions. `window-paints.csv` records milliseconds, actual paints and elapsed seconds from the separate source. The direct-peer transport may select a lower resolution. Actual 1080p60 and Web presentation require an independent LiveKit/receiver acceptance run. Review any missing counters or non-complete status as a test gap.
