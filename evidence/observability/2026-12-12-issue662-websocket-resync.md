# WebSocket history resync after cursor expiry (#662)

Windows, 2026-12-12 Moscow time. Web build and Go API at
`60270a68fa3bd79555d0186e52d0a909a74b5669` plus this QA scenario.
[Stack, versions and prerequisites](2026-12-11-issue662-realtime-recovery.md)
match the two-client realtime replay scenario.

```sh
python -m tools.qa.tracing_flow.realtime_resync.resync_flow
```

The receiver cuts its own browser connection. The sender sends one new
channel message while it is offline. The fixture ages just the chosen
synthetic cursor row in its own PostgreSQL before restoring network
access. The browser reconnects using the original cursor. The real server
emits `cursor_expired`, then `connection.ready` on the same socket.

| Local check | First run | Repeat |
| --- | --- | --- |
| Missing message recovered by an actual history request | PASS | PASS |
| No WebSocket replay of the missing message | PASS | PASS |
| Three committed rows, each rendered once on receiver | PASS | PASS |
| Next live message delivered on the recovered socket | PASS | PASS |
| Grafana links exact browser reconnect and completed API handshake | PASS | PASS |
| Fixed API outcome counter increases once | NOT_RUN | PASS |

Grafana readback verifies the linked reconnect and API ready spans while
the connection is open. The browser frame establishes the reason and the
API metric corroborates the aggregate outcome. Coalescing in the same live
trace, deployed readback and packaged native checks remain open.
