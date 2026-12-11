# Real WebSocket replay during telemetry loss (#662)

Windows, 2026-12-11. Web production build and Go API source
`d953fdc6041c44a82172acfc2dd131d441ee6c68` with the QA changes here.
Chromium 153.0.8010.12, PostgreSQL 17.6, Collector 0.161.0, Tempo 2.10.3,
Grafana 13.3.0. LiveKit 1.13.7 starts with the fixture. No media session is used.

Run sequentially from the checkout root with installed web dependencies,
Playwright Chromium, local Docker and loopback ports 4810, 4812, 4820,
4880–4882 and 24300 free.

```sh
python -m unittest tools.qa.tracing_flow.test_recovery_graph
python -m tools.qa.tracing_flow.realtime_recovery
python -m tools.qa.tracing_flow.realtime_recovery --collector-down
```

[Two independent browser contexts](../../tools/qa/tracing_flow/realtime_recovery.mjs)
use the real channel composer. The [observer](../../tools/qa/tracing_flow/recovery_socket.mjs)
takes only the receiving context offline and closes its real application socket.
No fabricated service replies, WebSocket events or page refresh during recovery.
[Readback](../../tools/qa/tracing_flow/recovery_graph.py) uses the Grafana
`boohtacord_tempo` proxy by trace ID. To locate server handshakes during the
normal run use TraceQL `{ name = "realtime.connect.ready" && span.app.flow.name = "realtime.reconnect" }`.
Only the disposable [runner](../../tools/qa/tracing_flow/realtime_recovery.py)
owns the stopped Collector. The fixture discards all local traces at shutdown.

| Check | Result | Observation |
| --- | --- | --- |
| Baseline | PASS | Receiver observed message.created and the rendered message |
| Offline | PASS | Sender got 201 while the disconnected receiver had no event or rendered copy |
| Resume | PASS | New socket used the last observed message event as its exact after cursor |
| Replay | PASS | One matching event across sockets, no full resync on the recovered socket |
| Live delivery | PASS | Third message received on the recovered connection, each rendered once |
| Persistence | PASS | Three ordered IDs, sender and SHA-256 body digests matched PostgreSQL |
| Normal telemetry | PASS | HTTP 202, client start, ready checkpoint and terminal, HTTP 101 and server ready |
| Correlation | PASS | Same receiver, session, visit, flow and attempt on all five spans |
| Collector stopped | PASS | Matching recovery export returned HTTP 503 while all three messages arrived |
| Wider acceptance | NOT_RUN | Production, physical devices, restart, voice, screen sharing and operational gates |

The normal run recorded 629 ms from client disruption to ready in one sample.
This is not a latency objective. The trace check rejects message bodies, message
IDs and the other account ID. The outage run does not claim stored telemetry.
[Controls](../../tools/qa/tracing_flow/test_recovery_graph.py) cover wrong edges,
identity, provenance, outcomes, leakage and foreign container ownership.
