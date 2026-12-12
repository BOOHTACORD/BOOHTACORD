# Two tabs in one authenticated Web session (#662)

Windows, 2026-12-12 Moscow time. Web build and Go API at
`60270a68fa3bd79555d0186e52d0a909a74b5669` plus this QA scenario.
[Stack, versions and prerequisites](2026-12-11-issue662-message-delivery.md)
match the two-client message scenario.

```sh
python -m unittest tools.qa.tracing_flow.two_tabs.test_tabs_graph
python -m tools.qa.tracing_flow.two_tabs.tabs_flow
```

Sign in on the first Chromium tab, open a second tab in the same context
and sign-in cookies, and send two different channel messages concurrently
through the regular composer. Both tabs render each message exactly once.

| Local check | First run | Repeat |
| --- | --- | --- |
| Same API account and relay session, two tabs | PASS | PASS |
| Two POSTs returned 201 with distinct message and trace IDs | PASS | PASS |
| PostgreSQL rows match the two IDs, sender and body digests | PASS | PASS |
| Both tabs render both committed messages once | PASS | PASS |
| Grafana shows one shared session and distinct visit and flow per send | PASS | PASS |
| Exact client and API spans join independently through commit and dispatch | PASS | PASS |

Each tab observed a 202 from the real relay for its own request span. The
readback queries those exact traces and checks every span for the expected
principal and action scope. The persisted traces exclude the synthetic
message bodies and row IDs. The runs cover local Web with a TEXT channel.
Deployed readback and packaged native checks are pending.
