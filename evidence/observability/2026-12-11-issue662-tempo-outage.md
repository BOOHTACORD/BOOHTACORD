# Chat and trace retry during Tempo interruption (#662)

Windows, 2026-12-11. Web production build and Go API at
`96a6fe4d99a531ebb06f89307e012e47788e5dcb` with this QA change.
The [disposable stack, versions and prerequisites](2026-12-11-issue662-realtime-recovery.md)
match the WebSocket recovery scenario.

```sh
python -m unittest tools.qa.tracing_flow.tempo_outage.test_tempo_control
python -m tools.qa.tracing_flow.tempo_outage.tempo_flow
```

Two Chromium contexts establish normal chat delivery. The browser then
acknowledges readiness to the Python runner, which pauses the exact
fixture-owned Tempo container. The Collector stays up. The test reconnects
the viewer WebSocket from its original cursor, observes the replay once,
receives a subsequent message and observes HTTP 202 for a batch containing
the original recovery context. The runner checks for a retry from the
Tempo exporter while Tempo is paused, then unpauses Tempo. PostgreSQL
matches all three committed message IDs and digests. Through Grafana,
the trace must contain the browser terminal and the linked API upgrade
and ready spans. The verifier checks that the message markers and sender
identity are absent from this trace.

| Check | First outage | Repeat |
| --- | --- | --- |
| Replay once and subsequent live delivery | PASS | PASS |
| Three committed messages | PASS | PASS |
| Browser HTTP 202 and Collector retry | PASS | PASS |
| Exact trace through Grafana after unpause | PASS | PASS |
| Browser recovery duration observed in the trace | 624 ms | 610 ms |

Control run with Tempo available passed at 623 ms after one Chromium login
failure. These observations cover brief suspension on a local stand.
Long outages, queue saturation or expiry, sampler behavior, voice during
Tempo loss, production and a full privacy audit remain separate gates.
