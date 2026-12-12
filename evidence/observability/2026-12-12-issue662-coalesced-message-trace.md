# Coalesced message hints preserve both causal links (#662)

Windows, 2026-12-12 Moscow time. Web build and Go API at
`761c2c4f9b8fafe9a448c2719dade8fedb1f1450` plus this isolated QA scenario.
[Stack, versions and prerequisites](2026-12-11-issue662-message-delivery.md)
match the two-client channel-message scenario.

```sh
python -m unittest tools.qa.tracing_flow.realtime_coalescing.test_burst_graph
python -m tools.qa.tracing_flow.realtime_coalescing.burst_flow
```

Sign in on two separate Chromium contexts. The real API commits two
channel messages. The receiver fixture buffers two original incoming
WebSocket hints and releases them unchanged together. The normal client
coalesces that burst. PostgreSQL has two matching message rows and the
receiver renders each exactly once.

| Local check | First run | Repeat |
| --- | --- | --- |
| Two distinct server events and committed rows | PASS | PASS |
| Both messages render once in the receiver | PASS | PASS |
| Exactly one receiver terminal for both causes across an extra export interval | PASS | PASS |
| Grafana shows two exact, server-confirmed links to the two API traces | PASS | PASS |
| Stored spans exclude message contents, row IDs and signed reference attributes | PASS | PASS |

This checks the channel-message client path on the owned synthetic
stack. Production and packaged native checks remain open for #662.
