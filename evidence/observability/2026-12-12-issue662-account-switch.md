# Telemetry isolation across a same-document account switch (#662)

Windows, 2026-12-12 Moscow time. Web build and Go API at
`43fc4237aa6130b2240e13c9d22dfd31c73dc809` with this QA scenario.
[Stack, versions and prerequisites](2026-12-11-issue662-realtime-recovery.md)
match the other disposable tracing scenarios.

```sh
python -m unittest tools.qa.tracing_flow.account_privacy.test_account_graph
python -m tools.qa.tracing_flow.account_privacy.account_flow
```

The same Chromium page signs in as A, sends a control message and
observes a matching 202 export. The next message commits while the browser
route holds the export containing its exact trace and span IDs. Clicking
the real logout confirmation returns 204. The browser cancels the held
request before the exporter deadline, without intervention from the
fixture. B then signs in through the same document, sends a message and
exports its matching trace. The fixture checks for replay of the held
span and compares the three PostgreSQL message IDs, authors and digests.

| Check | First run | Repeat |
| --- | --- | --- |
| Browser cancelled the held export | 50 ms | 50 ms |
| B entered the same document and the held export did not replay | PASS | PASS |
| Three committed messages under the expected principals | PASS | PASS |
| Grafana shows complete A and B controls and a server-only held operation | PASS | PASS |
| A and B have different server-bound sessions and visits | PASS | PASS |

Grafana readback rejects message canaries or the other account in each
trace. The held browser batch is labelled as lost in this observation.
Its committed server spans remain under account A. Public evidence
contains no trace bytes, binding identifiers or credentials.
Cross-origin changes, native clients and production are separate gates.
