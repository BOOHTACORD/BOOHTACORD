# Direct-message recovery after a lost confirmation (#662)

Windows, 2026-12-12 Moscow time. Web build and Go API at
`6ad787c6b303da5c8f3cd70d64f8c3e53cb04b97` plus this isolated QA scenario.
[Versions and prerequisites](2026-12-12-issue662-message-confirmation-retry.md)
match the channel-message recovery fixture.

```sh
python -m unittest tools.qa.tracing_flow.message_retry.test_retry_graph
python -m tools.qa.tracing_flow.message_retry.direct_retry
```

With only the lost POST and first receipt responses, the original
browser run observed the exact committed row reappear for the sender
before the manual retry click. The test below delays one real sender
WebSocket hint to exercise the manual path deterministically. The
recipient receives the original hint normally. The fixture releases
the sender hint unchanged after successful recovery.

| Local check | First run | Repeat |
| --- | --- | --- |
| The real server returns 201 once, followed by two exact receipt queries | PASS | PASS |
| PostgreSQL holds one matching DM row for the two participants | PASS | PASS |
| Each browser renders the committed result once | PASS | PASS |
| Grafana links failed confirmation, retry and receiver render | PASS | PASS |
| Stored spans exclude DM text, row and conversation IDs, and signed reference | PASS | PASS |

The repeat also checks the sender's history after releasing the
delayed hint. The result covers the isolated Chromium environment.
Deployed readback and packaged native checks remain open for #662.
