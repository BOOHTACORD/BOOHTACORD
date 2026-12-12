# Login, channel and direct message delivery (#662)

Local run, 2026-12-11. Web production build and API at
`a02b899c656cd6f1adb0f7340f9d52683729df6d` with this QA harness.
Windows, Chromium 153.0.8010.12, PostgreSQL 17.6, Collector 0.161.0,
Tempo 2.10.3, Grafana 13.3.0. LiveKit 1.13.7 starts with the shared stack
but the chat exercise does not join a media session.

From the checkout root with local Docker, installed web dependencies and
Playwright Chromium, leave localhost ports 4810, 4812, 4820, 4880–4882
and 24300 free. Run one disposable stack at a time.

```sh
python -m unittest tools.qa.tracing_flow.test_message_graph
python -m tools.qa.tracing_flow.message_delivery
```

[Browser](../../tools/qa/tracing_flow/message_delivery.mjs) records four
distinct request contexts. [Readback](../../tools/qa/tracing_flow/message_graph.py)
uses the local Grafana proxy for datasource `boohtacord_tempo` and reads each
trace directly by ID. To find the storage spans in a running local fixture use
TraceQL `{ name = "message.store" && span.app.storage.result = "committed" }`.
The [runner](../../tools/qa/tracing_flow/message_delivery.py) discards the stack
and never prints the private handoff.

| Check | Result | Observation |
| --- | --- | --- |
| Two logins | PASS | Each browser request matches the server parent, HTTP 204 and signed-in event |
| Channel | PASS | Member sends via composer, admin observes matching WebSocket event and rendered text |
| Direct message | PASS | Both open empty conversation before send, matching event and text arrive without reload |
| Persistence | PASS | Both IDs, SHA-256 body digests, author and DM recipient match PostgreSQL |
| Relay | PASS | Each send has a matching 202 batch and stored web client span |
| HTTP | PASS | Templated route, exact parent, 201 and route-specific sent event |
| Storage | PASS | Command and committed store share sender session, parent chain and successful outcomes |
| Realtime | PASS | Commit followed by successful dispatch on both HTTP spans |
| Privacy sample | PASS | No message canaries or password in four traces, no recipient ID in either send trace |
| Wider acceptance | NOT_RUN | Packaged clients, production, full privacy and fault matrix, alerts and rollback |

The login check validates the server span against the browser request header.
It does not require export of a pre-authentication browser span. The receiver
WebSocket evidence is matched by message ID, without claiming a receiver
trace link. The [negative tests](../../tools/qa/tracing_flow/test_message_graph.py)
include mismatched identity, replay, leakage, incorrect parent and missing dispatch.
