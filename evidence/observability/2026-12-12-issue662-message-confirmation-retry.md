# Recovery after a lost message confirmation (#662)

Windows, 2026-12-12 Moscow time. Web build and Go API at
`60270a68fa3bd79555d0186e52d0a909a74b5669` plus this QA scenario.
[Stack, versions and prerequisites](2026-12-11-issue662-message-delivery.md)
match the two-client message scenario.

```sh
python -m unittest tools.qa.tracing_flow.message_retry.test_retry_graph
python -m tools.qa.tracing_flow.message_retry.retry_flow
```

The sender POST and first lookup reach the real API and return HTTP 201
and 200 to the test route. The route discards both browser responses.
The sender has to use the normal retry button. The second lookup finds
the same committed message, and the sender renders that row. The second
client observes exactly one WebSocket delivery and renders the same row.

| Local check | First run | Repeat |
| --- | --- | --- |
| One POST and two receipt queries, no duplicate send | PASS | PASS |
| PostgreSQL matches one ID, sender, client ID and digest | PASS | PASS |
| One rendered message on each browser | PASS | PASS |
| Sender failure and successful retry share one flow | PASS | PASS |
| Receiver render links to the verified original API cause | PASS | PASS |

Grafana readback matches three exact browser terminal IDs accepted by
the relay. Sender attempt 1 is a network failure at the client even
though the server committed. Attempt 2 resolves the receipt and records
ack and render. The receiver has a separate session and a server-confirmed
link. Neither the message, its client and row identifiers, the signed
causal reference nor the other account appears in the stored trace.
The test uses synthetic accounts and a local channel. DM response loss,
native clients and the deployed environment are separate checks.
