# First-frame timeout and retry telemetry (#662)

Windows, 2026-12-12 Moscow time. Web build and Go API at
`60270a68fa3bd79555d0186e52d0a909a74b5669` with these changes.
[Stack, versions and prerequisites](2026-12-11-issue662-screen-media.md)
match the two-client screen scenario.

```powershell
$env:QA_FIRST_FRAME_RETRY = '1'
try { python -m tools.qa.tracing_flow.screen_media.screen_flow }
finally { Remove-Item Env:QA_FIRST_FRAME_RETRY }
```

A visible viewer selects the stream from a real LiveKit publisher.
The fixture delays attaching the receiver's native stream to the selected
video element. The product sees no first frame and uses its normal
automatic retry. The fixture attaches the stream once the actual browser
export contains the timeout terminal. The receiver decodes changing
video and its frame counter advances. The observed hold includes export
time and cannot serve as a playback or timeout latency measurement.

| Check | First successful run | Repeat |
| --- | --- | --- |
| Frames before release | 0 | 0 |
| New decoded frames in two colors | 15 | 25 |
| Same viewer flow and the same lease across attempts | PASS | PASS |
| Attempt 1 timeout at first_frame, reason deadline | PASS | PASS |
| Attempt 2 success with track, decode and first-frame checkpoints | PASS | PASS |

Grafana readback matches the exact browser terminal IDs after HTTP 202.
The initial fixture tried to release on a second assignment to the
element, which is not guaranteed on retry. Both successful runs release
on accepted timeout evidence. The test stops the share and checks cleanup.
The fault concerns the viewer's presentation boundary. It does not
simulate an SFU packet outage or measure physical capture or production FPS.
