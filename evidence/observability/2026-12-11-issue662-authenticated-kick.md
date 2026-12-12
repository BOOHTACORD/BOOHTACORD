# Authenticated browser voice removal through the outbox (#662)

Local run on 2026-12-11. Web production build, Go API and dispatcher source
`38bd804d71d04f4df2f729fd9780b1272fc6bb33`. The QA changes here supply the runner.
Windows, Chromium 153.0.8010.12, LiveKit 1.13.7, PostgreSQL 17.6,
Collector 0.161.0, Tempo 2.10.3, Grafana 13.3.0.

From the checkout root with local Docker, installed web dependencies and Playwright Chromium:

```sh
python -m unittest tools.qa.tracing_flow.test_kick_graph
python -m tools.qa.tracing_flow.authenticated_kick
```

[Browser](../../tools/qa/tracing_flow/authenticated_kick.mjs) and
[runner](../../tools/qa/tracing_flow/authenticated_kick.py) use disposable accounts.
Leave loopback ports 4810, 4812, 4820, 4880–4882 and 24300 free.
[Readback](../../tools/qa/tracing_flow/kick_readback.py) uses the Grafana
`boohtacord_tempo` datasource proxy on port 24300. The worker TraceQL query is
`{ name = "voice.sfu_revocation.attempt" }`. Both full traces are fetched by ID
inside the test and checked by the [graph verifier](../../tools/qa/tracing_flow/kick_graph.py).
The local data is discarded at shutdown. No private trace links are required.

| Scenario | Result | Observation |
| --- | --- | --- |
| Authentication | PASS | Separate Chromium contexts and distinct account IDs |
| Member tries to remove admin | PASS | HTTP 403 before joining |
| Join without microphones | PASS | Both voice docks and real peer connections connected |
| Admin confirms removal | PASS | HTTP 200, one lease revoked, member disconnected, admin connected |
| Browser relay | PASS | HTTP 202 for matching IDs and stored web span matching traceparent |
| API | PASS | Exact parent, POST route, status, actor and kick event |
| Server command | PASS | Matching session, successful commit and enqueue in order |
| Audit and outbox | PASS | Same actor and target, command cause, one completed attempt and notification marker |
| Worker | PASS | Separate root, single causal link, successful SFU outcome |
| Deployed and physical acceptance | NOT_RUN | No production changes, physical clients or audio quality measurements |

[Controls](../../tools/qa/tracing_flow/test_kick_graph.py) reject 13 mutations.
Worker selection also ignores unrelated attempts and rejects missing or duplicate matches.
The privacy check covers the disposable password and authorization markers in these traces.
Other flows, fault combinations, full privacy review, alerts, operator routes,
release rollback and packaged clients remain open under #662.
