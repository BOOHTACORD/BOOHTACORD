# Historical Flutter startup retry regression

This pilot replays the startup lifecycle defect from [#856](https://github.com/BOOHTACORD/BOOHTACORD/issues/856). The expected behavior is that late restore work cannot win after it times out or is superseded by a retry. The original implementation fails four of seven checks. The fixed implementation passes all seven.

Use Python, Git and the Flutter SDK version pinned by the repository. Prepare the locked Dart dependencies in both disposable checkouts. The commands below use the local pub cache. If it is cold, populate it with `flutter pub get --enforce-lockfile` before the offline run. Use the same SDK and cache on both revisions. This is a host Flutter test. Device, installed-build, release and physical results require their own checks.

Run from the root of the checkout that contains the QA runner. Set `$Flutter` to an absolute path without spaces to the pinned Windows SDK's `bin/flutter.bat`. Use a new worktree name for each replay.

```powershell
$baseline = 'a07ecade51655fe5ffceda006d7f326a0503c932'
$candidate = 'f02f60a12efa558fcf8dcb46a0a70f4ea7a1cf96'
$run = [guid]::NewGuid().ToString('N')
$red = Join-Path ([IO.Path]::GetTempPath()) "flutter-pilot-$run-red"
$green = Join-Path ([IO.Path]::GetTempPath()) "flutter-pilot-$run-green"
$fixture = 'clients/flutter/test/session_lifecycle/fake_effects.dart'
$retry = 'clients/flutter/test/session_lifecycle/startup_retry_test.dart'
$timeout = 'clients/flutter/test/session_lifecycle/startup_timeout_test.dart'
git worktree add --detach $red $baseline
if ($LASTEXITCODE -ne 0) { throw 'Baseline worktree creation failed' }
git worktree add --detach $green $candidate
if ($LASTEXITCODE -ne 0) { throw 'Candidate worktree creation failed' }
git -C $red restore --source=$candidate --worktree -- $fixture $retry $timeout
if ($LASTEXITCODE -ne 0) { throw 'Test overlay could not be applied' }

function Invoke-FlutterPilot($checkout, $app, $name, $expectedExit) {
    New-Item -ItemType Directory -Path (Join-Path $checkout '.out') -Force | Out-Null
    Push-Location (Join-Path $checkout 'clients/flutter')
    try {
        & $Flutter pub get --offline --enforce-lockfile
        if ($LASTEXITCODE -ne 0) { throw 'Locked dependencies are unavailable' }
    } finally { Pop-Location }
    python -m tools.qa.local_features.flutter_attempt_cli --checkout $checkout --flutter $Flutter `
        --app-sha $app --harness-sha $candidate --platform windows --output-name $name `
        --harness-path $fixture --harness-path $retry --harness-path $timeout --test $retry --test $timeout
    if ($LASTEXITCODE -ne $expectedExit) { throw "Unexpected Flutter attempt result for $name" }
}

Invoke-FlutterPilot $red $baseline startup-red 1
Invoke-FlutterPilot $green $candidate startup-green 0
```

For independent verification, use the same checkout, executable, SHA values, paths and output name with `--verify-saved`. The command checks the current Git inputs and decodes the recorded Flutter stream again. It preserves native exit codes and leaves the saved files intact. For example, verify the baseline with the variables from the previous block.

```powershell
python -m tools.qa.local_features.flutter_attempt_cli --verify-saved --checkout $red --flutter $Flutter `
    --app-sha $baseline --harness-sha $candidate --platform windows --output-name startup-red `
    --harness-path $fixture --harness-path $retry --harness-path $timeout --test $retry --test $timeout
if ($LASTEXITCODE -ne 1) { throw 'Expected a verified RED attempt' }
```

In both worktrees, inspect `.out/<attempt>/result.json`. Check that the application SHAs differ, the harness SHA, three Git blobs and test identifiers match, RED has four failures and GREEN has seven passes. The RED `stdout.jsonl` should show the expected assertion for each failing test. Exit codes 2, 3 and 4 indicate usage, rejected inputs and infrastructure failure respectively. Each attempt keeps its own stdout, stderr and result files. Retain the original directory when retrying, use a fresh attempt name, and keep the raw logs local.
