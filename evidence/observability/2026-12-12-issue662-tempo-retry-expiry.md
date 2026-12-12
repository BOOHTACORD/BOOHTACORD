# Chat and trace completeness after an extended Tempo pause (#662)

Windows, 2026-12-12. Production Web build and Go API at
`8a08273e8658899cc6a4688e2567d6d063c14531` plus this isolated QA scenario.
[Stack, versions and prerequisites](2026-12-11-issue662-tempo-outage.md)
match the short-pause scenario. The Collector uses the repository
configuration, including the 30-second export retry horizon.

```sh
python -m unittest tools.qa.tracing_flow.tempo_outage.test_expiry_control tools.qa.tracing_flow.tempo_outage.test_expiry_graph
python -m tools.qa.tracing_flow.tempo_outage.expiry_flow
```

The runner verifies the exact first sender graph in Grafana before
pausing only the disposable Tempo container. The API and Collector
stay running. Two channel messages during the pause arrive and render
once in both Chromium contexts. The relay returns HTTP 202 for both
exact sender terminals. After each acknowledgment, the runner observes
a fresh Collector expiry/drop event during a separate interval of at
least 36 seconds. After unpause, another channel message confirms that
Grafana readback and normal delivery recovered.

| Clean classified run | Observed |
| --- | --- |
| Owned Tempo pause | 86.4 seconds |
| PostgreSQL rows and renders | Four, each rendered once per participant |
| Collector expiry events | Two distinct scoped observations |
| Grafana healthy controls | Exact complete sender/API graphs before and after |
| First outage message in both reads | Partial sender graph |
| Second outage message in both reads | Complete sender graph |

The initial 85.4-second run also preserved all four chat messages and
recorded Collector expiry in both windows. It found a selected outage
trace after recovery, which prompted explicit per-trace classification.
Collector drop events are exporter-level diagnostics. The two exact
readbacks report the state of the selected message traces separately.
Queue saturation and deployed/native coverage remain separate checks.
