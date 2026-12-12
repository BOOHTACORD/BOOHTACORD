# Issue 835 — visibility of authenticated socket capability claims

Base 76fb1d656d13e1394e73f4333f6f5ec2aafab09d. The authenticated realtime route
uses connect_session.NewHandlerWithRoster and counts after WebSocket upgrade.
The deferred close decrements the active count even if roster subscription
fails. Public connections and rejected origins are outside this population.
A claimed capability does not prove successful setup, recovery, authorization
to perform a feature or a distinct user.

The HTTP recorder publishes identically named private Prometheus and OTLP
instruments. These dashboard queries select the Collector job only. The API
collection timestamp guards each version and instance before aggregation.
An API without central export may lack an instance label. The isolated test
used one such API. If multiple producers have indistinguishable labels the
dashboard cannot separate them. Missing or stale instances give partial
coverage. An observed zero is retained.

## Isolated run 835-cap-runtime on 2026-12-11

- PASS — native tests for connection handling, HTTP metrics, central
  projection, metric startup and incident recording.
- PASS — a local Go test overlay used a synthetic authenticated principal
  with the real handler, loopback WebSocket clients, recorder and OTLP
  provider. A wrong Origin returned 403. One connection remained open at
  the last flush. Seven additional connections per other class were
  accepted and closed. The stored counters were 1 for neither and 7 each
  for both, maintenance_only and roster_only. No extra class was created.
- PASS — Collector 0.161.0, Prometheus v3.11.2 and Grafana 13.3.0 on a
  dedicated network. Two-second scrape interval and forced SDK flushes.
  Before emission the panels were empty. Chromium rendered four series
  per panel. Both queries stopped returning data after the API timestamp
  aged past 60 seconds while the scraped gauge was still present. Private
  results include raw.json, results.json and panel-26.png and panel-27.png.
- PASS — promtool fixtures cover missing and future timestamps, stale
  versions and instances, an unrelated scrape job, measured zero and
  aggregation of two current instances. Rate is calculated before summing.
- NOT_RUN — production rollout, rollback, real release clients and multiple
  live API instances. The source change is limited to dashboard and catalog
  consumers, tests and evidence. Revert those together to restore the prior
  view. Issues #835 and #662 remain open.
