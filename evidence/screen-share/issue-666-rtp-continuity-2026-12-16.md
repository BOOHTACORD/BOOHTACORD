# Issue 666: RTP measurement continuity

Status: partial diagnostic fix; issue acceptance remains BLOCKED.
Base: `c8c08a3316871a5e8d8e4eaa4409378468e34d5e`, plus the
uncommitted changes accompanying this evidence. Production was not changed.

The baseline harness previously matched cumulative RTP counters only by RID.
In a regression fixture, replacing a stream with another same-RID stream whose
counter had already advanced yielded 9900 FPS. Two simultaneous streams sharing
a RID also yielded the wrong percentile. The tests failed before the change and
pass after it. A known, unchanged stream moving from 100 to 130 frames over one
second reports 30 FPS. Changed, duplicate, or unavailable stream identities
do not contribute a cross-stream delta. Local opaque revisions keep raw WebRTC
identifiers out of the report.

On Windows, Chrome and an isolated local LiveKit server 1.13.7 ran separate
publisher and viewer browser contexts with a moving synthetic 1080p source
requested at 30 FPS. Across ten one-second counter samples, the encoded p05 was
29.94 FPS and decoded p05 was 27.95 FPS. Both matched an independent counter
delta calculation. These are measurements, not substituted settings or quality
thresholds; per-second sampling and this short same-host run limit conclusions.
The task-owned container was removed after the run. The server image ID was
`sha256:6fd3b7088874c4d119160dd688798dfec852bc014786d392caad15f6f63912a3`.
The host was Windows 11 Pro 10.0.26300, Intel i7-12700, Chrome 158.0.8127.108;
installed GPUs were Intel UHD 770 and NVIDIA RTX 5080. The active encoder and
GPU acceleration were not independently established.

A separate local SFU test exercised the production viewer playback observer and
quality formatter against a 30 FPS synthetic stream. Its three two-second samples
were 29.5, 30.5 and 30 FPS; the resulting label was
`1920 × 1080 · 30 FPS у зрителя`. It did not render the complete application.

Three further 1080p60 synthetic same-host runs lasted at least 301 seconds each.
Encoded/decoded/callback p05 FPS were respectively 58.92/56.95/39,
58.90/56.87/35 and 58.92/58.89/52. Callback gaps over 500 ms were 2, 4 and 0;
the maximum gaps were 3073, 3173 and 95 ms. The callback rate is not monitor
scanout FPS. The first runs overlapped other workloads, and CPU utilization was
observed at 100%; the later run occurred with lower observed utilization.
Numbered-frame readback itself adds measurement work. These are uncontrolled
local observations, with no causal conclusion or hardware quality claim.

Focused Chromium checks: 15 passed. The full screen-profile browser suite:
27 passed, three isolated-SFU tests skipped in the no-token run; the two new
isolated SFU tests were also run separately and passed. The full Web unit suite
passed 2,306 tests across 657 files. Web
production build passed with a test-only public origin. The three long runs
used the same test body before its title was made independent of the FPS mode.

The native Contracts command on Windows failed during its Python suite: 2,367
tests, 11 failures, 149 errors and 56 skips. Observed causes included a missing
`pystoi` module, Unix executable/path assumptions, Windows file permissions,
and inherited Git configuration clashes. This is not a successful Linux CI run.

The historical macOS-to-Web performance problem was not reproduced or fixed by
this diagnostic change. Physical Mac sender and receiver, independent observer,
window/display, codec A/B, physical repeated 1080p60 runs, audio, rollback,
and the issue's before/after device matrix remain NOT_RUN/BLOCKED. Same-host
synthetic measurement cannot establish physical capture, compositor, real
network, audio or perceived quality, and cannot close issue #666.

## Continuous five-minute sampling

The original browser probe capped collection at 180 seconds, and the coordinated
native stage probe used a 60-second steady window. The extended browser option
collects a continuous 300-second window. The Mac coordinator's `--soak` mode
sets a separate bounded publisher budget and preserves the 30-second warmup.
The short fault, descriptor and lifecycle probes keep their original budgets.

Chromium reproduced rejection of the 300-second window and of invalid timing
falling through to sampling. The focused run passed six tests after the fix.
The Mac stage tools passed 20 Python tests, seven Node tests, and five Flutter
tests against the isolated source-policy package. The physical `--soak` flow
and compiled Mac QA app remain NOT_RUN.

The isolated Windows Web→Web long test passed its counter and window checks
with one continuous measurement of 300.64 seconds. During concurrent verification
work, the 1080p60 source returned 2.99 encoded p05 FPS and zero decoded/callback
p05 FPS, with 77 callback gaps over 500 ms and a 10.93-second maximum gap. This
records a degraded local media run, not a quality pass. No bottleneck is attributed
from this run alone. The fixture removed its owned LiveKit container.

A sequential rerun after the contract workload ended observed 300.61 seconds,
59.86 encoded p05 FPS, 58.93 decoded p05 FPS and 55 callback p05 FPS. It recorded
zero callback gaps over 500 ms and a 50.4 ms maximum gap. Both runs reported a
1080p60 capture setting. These observations document two host conditions;
they do not independently establish a causal link or pass the Mac quality gate.

## Linux contract verification

The exact base was checked in a separate Linux Git clone. Its Python suite
passed 2,421 tests with 44 skips. The first aggregate run stopped at the DM DTO
check because the runner lacked Dart. The remaining stages passed after adding
the pinned Linux Dart 3.13.5 from the checked SDK archive.

The candidate's first full Linux test overlapped the Windows media probe and
reported timeouts in the PowerShell traceability and Docker Compose tests. Both
tests passed on the same candidate in isolation. The complete serial
`python -m tools.ci.native.contracts` run then exited 0 with Python 3.12.15,
Node 24.18.0, and Dart 3.13.5. Its Python suite ran 2,425 tests with 44 skips;
contract generation, traceability, workflow, SBOM, and Compose checks passed.
This verifies the local native Contracts command on Linux. Hosted CI and paired
physical device acceptance require their own evidence.

A follow-up makes all four moving profiles explicit in the Mac coordinator.
The legacy indexed cases stay unchanged. Twenty-one near-scope Python tests
and the full Linux Contracts command passed for this follow-up, including the
new profile regression. The native Python suite ran 2,426 tests with 44 skips.
Receipt-level physical coverage for those profiles remains NOT_RUN.

See [browser compositor submission measurements](issue-666-compositor-submissions-2026-12-16.md)
for the separate Windows browser tab capture comparison.
