# Real LiveKit voice admission and two-client screen flow (#662)

Local run, Windows, 2026-12-11. Web production build and Go API source
`bddbdc496fee517a511aa2b2ef80fc1666872a08` plus this harness.
Chromium 153.0.8010.12, LiveKit 1.13.7, PostgreSQL 17.6, Collector 0.161.0,
Tempo 2.10.3, Grafana 13.3.0. Both accounts join without microphones.

From the checkout root with installed web dependencies, Playwright Chromium,
local Docker and free loopback ports 4810, 4812, 4820, 4880–4882 and 24300:

```sh
python -m unittest tools.qa.tracing_flow.screen_media.test_screen_graph
python -m tools.qa.tracing_flow.screen_media.screen_flow
```

[Browser](../../tools/qa/tracing_flow/screen_media/screen_flow.mjs) uses two isolated
contexts. The [publisher](../../tools/qa/tracing_flow/screen_media/screen_journey.mjs)
replaces only the display picker with a moving silent 640 × 360 canvas.
The selected output profile is 720p at 30 FPS. No physical capture or FPS claim.
[Export observation](../../tools/qa/tracing_flow/screen_media/screen_export.mjs)
reads terminal identities from HTTP 202 OTLP batches using the web lockfile's
Buf protobuf reader. [Grafana readback](../../tools/qa/tracing_flow/screen_media/screen_graph.py)
fetches those traces through the local boohtacord_tempo datasource by ID.
TraceQL `{ name = "screen.view" && span.app.flow.outcome = "success" }` can
include the local preview. Only the receiving page's matching terminal counts.
The disposable stack is removed after the run. No raw identifiers are logged.

| Scenario | Result | Observation |
| --- | --- | --- |
| Voice admission | PASS | Separate authenticated accounts, session, visit and media identities |
| Both leases | PASS | Browser API request → HTTP 201 → voice.lease.server |
| Both credentials | PASS | Each URL uses its issued lease, HTTP 200 → voice.credential.server |
| Voice ready | PASS | Lease, credential, connect and ready checkpoints, connected peers |
| Publication | PASS | Sender preview decoded, screen.share.start terminal at publish |
| Receiver | PASS | Preview image loaded, advancing video frame counter, both dominant colors |
| First frame | PASS | Receiver select, subscribe, track, decoded and first_frame in screen.view |
| Diagnostics | PASS | Sender profile and telemetry returned 204 |
| Stop | PASS | Sender track ended, receiver player hidden and detached, voice retained, stop stored |
| Wider acceptance | NOT_RUN | Physical devices, production, sound, reconnect under share and alerts |

The join scope keeps its original attempt ID. Subsequent media traces must match
the compact lease ID from the same API response. [Negative controls](../../tools/qa/tracing_flow/screen_media/test_screen_graph.py)
cover missing credentials, swapped preview, other media, missing decode,
foreign account data and a mismatched terminal.
