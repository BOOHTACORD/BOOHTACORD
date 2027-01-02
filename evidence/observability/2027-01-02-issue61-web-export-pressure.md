# Web trace export under message and screen activity · #61 D8

2 January 2027 · local diagnostics · release acceptance remains open

## Source and setup

Base `afb44f995ecfd445f6302ca4db42ae0bfbff2561` (PR #1073).
Tested Web overlay SHA-256, with LF line endings, relative to clients/web/src/telemetry/export_session.

| File | SHA-256 |
| --- | --- |
| processor.ts | 5f4f1cdc3aabea77523771974038e5efa8e4be6724fb68174630bb3099c4fb26 |
| pressure.spec.ts | 69edf9831d27c2a872c29ceb5915e851057b96510031a580d9479d8ea70e9021 |

The feature registry also records the scope. Web 1.0.59 r67, Chromium headless,
Node 24.18.0, Go 1.26.4, PostgreSQL 17.6, LiveKit 1.13.7, Collector 0.161.0,
Tempo 2.10.3 and Grafana 13.3.0 ran on one WSL host. Data, accounts and video sources
were synthetic. The API, WebSocket, media server, OTLP relay and storage were real.
Only disposable Docker resources and loopback endpoints were used in the runtime scenarios.

## Regression and correction

A queue of 128 records drained just one batch of up to 16 per 5 seconds. Sustained activity
filled it even when the relay accepted every submitted batch. Two baseline runs at the lower
rate each lost 97 records between the first and last observed health counters. The faster run
lost 403. These are counts of all diagnostic records. Chat messages remained visible.

The [processor](../../clients/web/src/telemetry/export_session/processor.ts) can drain
up to four sequential batches in one tick. Further batches require a complete first-try
acknowledgement and time for a full request timeout before the next tick.
HTTP 429 suppresses additional batches for one minute. Existing bounded retries
of the current batch, session fences, queue capacity and payload limits are preserved.
The IP quota remains 120 requests/minute. Sustained backlogs on several clients behind
one address can exhaust it. The limit test below exercises exhaustion directly.

## Observations

| Series | Spacing after receipt | WS and receiver UI | Corresponding HTTP client spans found in accepted batches |
| --- | ---: | ---: | ---: |
| Base, twice | 2500 ms | 20/20 each | 15/20 each |
| Base | 1200 ms | 40/40 | 17/40 |
| Intermediate, up to three batches | 1200 ms | 40/40 | 37/40 |
| Final | 2500 ms | 20/20 | 20/20 |
| Final | 1200 ms | 40/40 | 40/40 |

Half the sends were TEXT, followed by as many DMs. The local measurement driver extended
[message_delivery](../../tools/qa/tracing_flow/message_delivery.mjs) with Chromium
Network.requestWillBeSent and Network.webSocketFrameReceived monotonic timestamps in
two contexts of one browser, matching the response ID to the receiver event.
Playwright callback timing from an earlier pilot was excluded because event dispatch
could understate elapsed time. All final sends matched distinct WebSocket events,
rendered messages, database digests and complete [graphs](../../tools/qa/tracing_flow/message_graph.py)
retrieved via Grafana. Both logins and sender isolation were checked. Accepted export
batches were checked for private values with the existing relay probe in bounded groups
of 16 batches on the final runs. The baseline probe retained up to 24 batches. In the baseline 20-message runs the final five packets each contained one record.
The observed baseline message queues drained before the timeout. No API log or Collector metric
canary was detected by the final checks. Dropped counters started at one and did
not increase during the final observed intervals.

The fast final run yielded 12.169 ms TEXT and 7.936 ms DM p95, 20 samples each
(nearest rank). The slower run gave 12.804 and 9.026 ms, ten samples each.
These are local network event intervals. They exclude UI time before sending.

Two publishers sent red and blue moving canvases through LiveKit to a third browser
context using the 720p30 selection. The viewer switched 20 times, waiting 3.5 s
after seeing each new color. The baseline produced 20 visible changes but only nine
observed successful view terminals including initial selection. Its health counter
rose from 1 to 146 dropped records. The final run verified 21 complete view groups
including initial selection, with no increase in the observed dropped counter.
Each had two attempts sharing the same flow, superseded then successful. Each terminal
ID matched the same viewer in Tempo. Excluding initial selection, p95 from the first
attempt to the successful terminal was 112 ms. Timing just the final attempt gave 61 ms.
Independent click-to-decoded-color sampling gave 113.7 ms p95. This observation
does not measure physical display latency or media capacity.

## Repeatable checks

From the repository root with the [local prerequisites](../../tools/qa/tracing_flow/README.md).

```sh
npm --prefix clients/web test -- src/telemetry src/voice/screen_viewer_observation.spec.ts src/voice/screen_viewer_first_frame.spec.ts
python3 -B -m tools.qa.tracing_flow.telemetry_limit.limit_flow
```

The focused suite passed 46 tests. On the local 429 run, three identical attempts
were spaced 2076 and 2073 ms apart. Replay and live chat were delivered. The post-window
health observation in Grafana reported queued 0, retried 22 and dropped 112.
Loss under deliberate rate limiting remains visible. This differs from a healthy relay.

The multi-message and switching figures above are additional local observations from
temporary drivers. See [recovery and Web QA](2027-01-02-issue61-web-recovery.md). The listed commands cover the committed regression and 429 test.
The full D8 methodology, shared-IP capacity, signed clients, physical media,
production and release approval remain unverified. No raw identifiers, message
contents, credentials or trace payloads are included.
