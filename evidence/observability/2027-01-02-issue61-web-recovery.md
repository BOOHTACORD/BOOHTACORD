# Web voice recovery and local QA · #61 D8

2 January 2027 · [Web overlay, base commit and environment](2027-01-02-issue61-web-export-pressure.md)

## Recovery verification

The faster relay exposed a second successful `screen.view` when a viewer recovered
on a new track. The original observer failed at the relay stage. The
[reconnect check](../../tools/qa/tracing_flow/screen_media/screen_flow.mjs)
now waits for the initial receipt before cutting the transport. It requires seven
distinct trace IDs, including both decoded views and the reconnect on the same lease.
The second view must start at or after reconnect begins. Duplicate successes within
one phase and ambiguous receipts fail. The physical microphone remains unused.

```sh
python3 -B -m unittest tools.qa.tracing_flow.screen_media.test_recovered_view tools.qa.tracing_flow.screen_media.test_screen_graph tools.qa.tracing_flow.screen_media.test_first_frame
QA_VOICE_RECONNECT=1 python3 -B -m tools.qa.tracing_flow.screen_media.screen_flow
```

All 22 graph tests passed on Windows and Linux. A separate local observer probe
used synthetic OTLP packets to check duplicate receipts before and after the
interruption, different trace IDs with a shared span ID, a late duplicate while
waiting for the other client, a repeated phase transition, separate views, and
linked timeout handling. Seven controls passed. These checks cover receipt parsing.
The real browser run below separately checks the actual graph.

## Repeated local journey

The initial canonical run observed 15 moving frames and 3 new frames after
interruption. A temporary driver then reused the two authenticated Chromium
contexts, re-opened both pages in each cycle and left the channel between cycles.
It used the same graph validator with the additional final ordering and identity
checks. A single completed run verified 20 of 20 cycles and 140 distinct traces.
All 40 admission requests returned 201, all 40 credential responses returned 200.

| Interval in milliseconds | Samples | p95, nearest rank | Maximum |
| --- | ---: | ---: | ---: |
| Publisher join, trace | 20 | 154 | 234 |
| Viewer join, trace | 20 | 128 | 141 |
| Publisher click to connected label | 20 | 211.3 | 285.5 |
| Viewer click to connected label | 20 | 180.3 | 196.9 |
| Viewer reconnect, trace | 20 | 2075 | 2092 |
| Cut to observing at least two more frames on the new track | 20 | 3363.1 | 3365.3 |

The last row includes polling delay. [ActionScope](../../clients/web/src/telemetry/action_scope/scope.ts)
uses Date.now() for terminal timestamps. The frame probe used performance.now().
For cycle 2, the trace ended 4379 ms after the cut by wall clock. The frame probe
observed 3365.3 ms of monotonic elapsed time. The two clocks and observation points
cannot be treated as interchangeable. The underlying discrepancy remains unresolved.

Earlier series stopped at the first user's connection check on cycle 13 and at the
preview image on cycle 15 respectively. In the latter, all 98 traces from the
14 completed cycles were present. One reconnect trace lasted 5115 ms versus
3121 ms until frames were observed. Neither partial series is pooled with the final one.
The completed series observed 20 successful preview starts and 20 JPEG responses.
Each cycle also recorded a failed preview request event on each page. The driver
did not record their methods or wait for a DELETE receipt. That run does not verify stop.

A separate control timed out waiting for a browser DELETE response despite one
server-side 204 and zero remaining files. In three fresh cycles Chromium aborted
each DELETE after 249, 250 and 249 ms, consistent with the
[250 ms client grace](../../clients/web/src/voice/screen_preview/uploader.ts).
All three had an aborted viewer GET as well. The isolated API counters showed
three DELETE 204, three POST 201, three GET 200 and three GET 204. No 503 or
remaining preview files. All 21 traces were verified. This is server-side
completion after the client stopped waiting. The client did not receive a 204.

## Timing controls

While running the Web suite, the admin readiness age check failed once in 622
accessibility scenarios. Its first observation after advancing the browser clock
was 22 s instead of 21 s. The clock kept advancing with real elapsed time.
A 1150 ms host delay after the 20 s assertion reproduced the failure.
The response fixture and paused browser now use the same time origin. The test
still requires 20 s, 21 s, one automatic GET and exactly one explicit retry.
Three repeats of the three readiness scenarios passed both with the injected
delay (9/9) and without it (9/9). The delay was only used in a disposable copy.

## Local Web verification

From the repository root, with the isolated test LiveKit environment configured.

```sh
./tools/qa/local_features/check.sh --platform web --base afb44f995ecfd445f6302ca4db42ae0bfbff2561 --real-stack \
  --feature auth --feature chat --feature connection_status --feature idle_afk \
  --feature screen --feature telemetry --feature voice
```

The final Web run completed all 29 stages including 2930 unit tests, build,
1301 Playwright tests in 24 suites, both critical journeys and stable sources.
The generated status was REVIEW_REQUIRED. The Web run used the same browser
sources and fixtures as this change, worktree digest
`91d4bb50a7d6819b51a0c822bfe95eefa21c6eeb14af9eabbdb87ce324ae94aa`.
Later receipt verifier checks ran separately in the tracing journeys above.
An earlier run lacked the isolated SFU and a second hit the age failure.

Selected full-resolution synthetic captures reviewed for the unchanged UI.

- At 320 px, the microphone warning and both join buttons fit. After a readiness
  503, all three dependencies are stale. The alert and retry action are visible.
- At 390 px, the media warning explains that earlier reports are stale. After
  recovery, sending shows 30 FPS while receiving, decoding and display lack data.
  The two-member voice room controls are visible. A tooltip overlaps secondary
  text in the dock without covering the controls.
- At 637 × 584, the screen picker shows 1440p30 selected. Both actions fit.

- At 393 and 1440 px, the recovered player shows a colored video frame and
  three participants. The desktop sidebar still shows a pending preview at capture.
- At 390 px, the login retry interval is readable. History wraps long attachment
  names above the composer. At 320 px, chat and roster have separate retry buttons.
  At 1440 px, an idle participant has an amber marker within the online group.

These observations cover the selected states. They do not establish physical
audio, display latency, a shipping client build, load capacity or release approval.
