# Issue 835 WP4 — client voice recovery in Grafana

**PASS for isolated query and rendering checks** on 2026-12-11.
Codex tested base `9f794323cec65631f84d1205cd8c85354bdcd597` plus the incident
dashboard, generated signal catalog and dashboard tests in this change.
The producer, application, delivery configuration and alert policies are unchanged.

## Procedure

On Windows with Linux containers, run the Go tests under
`backend/internal/observability/ingest_client_traces/voice_recovery` and
`python -m unittest tools.observability.signal_catalog.test_voice_recovery_dashboard`.
All seven panel assertions failed against the original dashboard and passed
with this change. All 46 catalog and dashboard delivery tests passed, including
those seven. The catalog rebuild and `--check` agreed on 314 signals.
Four previously unconsumed OTLP metrics now point to `boohtacord-incidents`.

The isolated integration check used an external Go test overlay to invoke the
existing Observe function with synthetic, bounded Web attributes. It sent
ten batches two seconds apart via the SDK HTTP exporter. Each contained start
and retry with network, success with none, cancel with user and terminal with
access. Input values were 4,500 ms duration, two attempts and 1,000 ms delay.

The fixture ran Collector 0.161.0 with the repository collector configuration,
Prometheus 3.11.2 with the repository boohtacord-otel-metrics job and a two-second
scrape interval, and Grafana 13.3.0 with the checked-in dashboard. With a healthy
scrape and no observations all four queries returned empty vectors. Separate
promtool rule tests covered absence, a flat event counter that measured zero,
foreign jobs, excluded events and positive histogram distributions.

## Results

Grafana datasource queries used a one-minute rate interval. Chromium opened each
panel with its Grafana rate interval and rendered the expected Web legend.
All four browser datasource requests succeeded. Both fixture runs cleaned up
their isolated containers and networks.

| Panel | Series | Result |
| --- | ---: | --- |
| 22 | 5 | Each event had a positive per-second rate, grouped by platform, event and reason |
| 23 | 3 | Estimated duration p95 of 4.8 s for success, cancel and terminal separately |
| 24 | 3 | Estimated attempt p95 of 1.95 for each of the same three outcomes |
| 25 | 1 | Estimated retry backoff p95 of 0.99 s for Web network retries |

The percentiles interpolate histogram buckets. They are estimates of reported
samples. They cannot establish unique session counts, physical audio recovery
or end-user time to readiness. The test starts at the Go observer and does
not verify browser emission, production ingestion, deployment or alerts.
The private API reconnect counter is outside this OTLP path. Issue #835 stays open.
