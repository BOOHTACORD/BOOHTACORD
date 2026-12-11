# WebSocket recovery across sampling profiles (#662)

Windows, 2026-12-11. Web production build and Go API at
`43fc4237aa6130b2240e13c9d22dfd31c73dc809` with this QA change.
[Stack, versions and prerequisites](2026-12-11-issue662-realtime-recovery.md)
match the WebSocket recovery scenario.

```sh
python -m unittest tools.qa.tracing_flow.sampling.test_partial_graph tools.qa.tracing_flow.sampling.test_unsampled_graph
python -m tools.qa.tracing_flow.sampling.sampling_flow inherited
python -m tools.qa.tracing_flow.sampling.sampling_flow off
python -m tools.qa.tracing_flow.sampling.sampling_flow unsampled
```

All profiles use two authenticated Chromium contexts and a separate
disposable stack. The receiver resumes from the original cursor, sees
the missed message once, and receives one more message. PostgreSQL matches
all three message rows. The runner reads the API container's sampler
variables and explicitly configures the browser build for each profile.

| Profile | Web ratio | API sampler | Tempo via Grafana |
| --- | --- | --- | --- |
| Inherited | 1 | parentbased_traceidratio, root ratio 0 | PASS. Exact browser terminal, start, checkpoint, and linked API upgrade and ready spans |
| Explicit off | 1 | always_off | PASS. Three exact browser spans in both reads, separated by eight seconds. No API spans in those reads |
| Unsampled | 0 | parentbased_traceidratio, root ratio 0 | PASS. Unsampled recovery context on the wire and zero receiver browser export requests over a full flush interval. Two exact trace lookups return HTTP 404. Sampled authenticated HTTP control is present |

The incomplete and missing graphs match the configured sampling policy.
Chat passed independently in every profile. Evidence contains counts and
decisions without trace payloads, credentials or message contents. This
covers deterministic endpoints of sampling for Web. Intermediate ratios,
aggregate coverage and resource use, native clients and the deployed
environment remain outside these runs.
