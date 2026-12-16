# Issue 666: browser callbacks and compositor submissions

Base `c8c08a3316871a5e8d8e4eaa4409378468e34d5e`. The tested QA candidate
followed `1c5f7413bc40f722666e894a38220b8ef90aa797` plus the submission probe
changes accompanying this evidence. Production and the production viewer
observer were unchanged.

Two separate Chrome 158.0.8127.108 processes captured an owned numbered
synthetic tab and used an isolated LiveKit 1.13.7 room on Windows. The browser
verified the `browser` capture surface and 1920 × 1080 at the 60 FPS setting.
The selected route was UDP and the codec was VP8. Across 300.12 viewer seconds,
encoded and decoded p05 were 58.95 and 59.37 FPS. Presentation callback p05 was
30 FPS, with a maximum gap of 49.8 ms, no gaps over 500 ms, and 14,750 readable
numbered markers. This predates the new browser submission probe.

In a subsequent short run, the legacy callback p05 was 31 FPS. The production
viewer observer using the native browser counter reported 58.9, 59.9, 59.1,
57, 52.5, 59.8, 59.2, 60 and 59.5 FPS in its two-second windows on that same stream.
These observations have different interval definitions and show why the
callback count and `presentedFrames` counter must appear separately.

The QA probe keeps legacy callback and gap metrics and adds browser compositor
submission p05, median, and the number of valid sampled windows. It excludes
unknown/reset/reattached and non-visible windows. A known interval with no new
submissions remains a measured zero. These counters describe browser frame
submission rather than physical monitor scanout. The test video contains only
synthetic pixels and reports no raw stream or candidate identifiers.

With the new probe, the repeated 1080p60 tab test measured submission p05
57.83 FPS and median 59.85 FPS over 18 valid windows, alongside callback p05
30 FPS. The production observer reported 57.5 to 60.7 FPS in the same run.
The 30 FPS LiveKit fixture measured submission p05 29.86 FPS and median 29.95
FPS, and the production viewer formatted a measured sample as `30 FPS у зрителя`.
Chromium passed 32 screen-profile checks, with three no-token skips; the two
focused LiveKit scenarios passed in an isolated run with tokens. The owned
Chrome processes and the LiveKit fixture were removed after the tests.

The paired physical Mac matrix and root cause of the historical Mac-to-Web
problem remain NOT_RUN/BLOCKED. No SLO is asserted by these measurements.
