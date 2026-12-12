# Web message traces with 50% root sampling (#662)

Windows, 2026-12-12. Production Web build and Go API at
`8a08273e8658899cc6a4688e2567d6d063c14531` plus this isolated QA scenario.
[Stack, versions and prerequisites](2026-12-11-issue662-sampling.md)
match the earlier WebSocket sampling profiles.

```sh
python -m unittest tools.qa.tracing_flow.sampling.test_mixed_graph
python -m tools.qa.tracing_flow.sampling.mixed_flow
```

Two real Chromium contexts use synthetic accounts and a local channel.
The sender's production Web build sets root sampling to 0.5. The API
inherits remote decisions with its own root sampling set to zero.
The runner compares each actual wire flag with the locked Web SDK's
decision rule and checks sampled graphs through Grafana. A sampled
browser terminal must have been accepted by the relay. The readback
binds it to the exact API message route, committed store and sender
render. Unsampled sender trace IDs require two Grafana HTTP 404 reads,
eight seconds apart, after sampled graphs have settled.

| Local result | First | Repeat |
| --- | ---: | ---: |
| Committed messages, with one render per participant | 13 | 14 |
| Sampled sender/API graphs verified | 6 | 6 |
| Unsampled sender trace IDs absent in both reads | 7 | 8 |
| Wire flags matching deterministic SDK decisions | 13 | 14 |

PostgreSQL matched every owned message ID, author and digest. The
readback checked that the stored sampled traces excluded message text,
row IDs and the other account. The test stops once both flag classes
contain at least six observations, within a 32-send cap. The observed
counts describe that bounded sample. Collector queue saturation,
long-outage expiry and deployed/native coverage remain separate.
