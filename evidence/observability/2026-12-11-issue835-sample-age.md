# Issue 835 — reported media sample age at receipt

Base ca5489af14f8ed1920d0f2006c6b2d4014431f5b. The existing Go observer records
finite ages from 0 through 15000 ms, including stale reports above 5000 ms.
The incident question is how old incoming samples were over the last five
minutes. Latest-report gauges answer a different question. Panel 28 on
boohtacord-media-qoe uses the OTLP job only, with bounded dimensions and
a positive count guard. Its p95 is a bucket estimate.

## Local run 835-age-runtime, 2026-12-11

- PASS — the baseline dashboard lacks panel 28 and the new test fixture fails
  to load it. After adding it, 14 media dashboard and 42 catalog tests pass.
  The generated catalog has one additional consumer and 314 signals.
- PASS — native Go aggregate tests, including the OTLP payload test. A local
  test overlay invoked the same aggregate observer ten times per population
  at two-second intervals. No production endpoint or credentials were used.
- PASS — Collector 0.161.0, Prometheus v3.11.2, Grafana 13.3.0. The isolated
  scrape interval was two seconds. Before the fixture, the query returned no
  rows. Stored samples from desktop_web showed 95 ms for a playing sender
  reporting 100 ms and 9750 ms for a stalled receiver reporting 10000 ms.
  Missing and invalid (15001 ms) populations were absent. Filtering each
  direction separately returned one series. Chromium rendered both legends
  with a successful datasource response. The private run retained results.json,
  panel-28.png and final.log. Its containers and network were removed.
- PASS — promtool parsed 24 dashboard rules. A separate fixture confirmed
  an empty window stays absent even with another job emitting data, and
  an observed zero remains zero.
- NOT_RUN — physical playback, client age accuracy, deployed dashboard,
  production retention, performance budget and release rollback. No media
  or transport code changed. Reverting the panel, field list, test and catalog
  restores the prior source configuration. Issues #835 and #662 remain open.
