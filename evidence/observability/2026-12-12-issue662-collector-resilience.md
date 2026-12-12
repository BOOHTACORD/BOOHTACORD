# #662 · Collector outage and queue pressure

The exercises use an owned disposable Docker stack with Chromium, PostgreSQL,
API, Collector 0.161.0, Tempo 2.10.3, and Grafana. The source starts from
PR #924 and its exact tested code tree is
`349daf9bfe871be0c629faa202e50f07546fa710`.

## Collector stops responding

- Paused only the owned Collector for 83.2 seconds with Tempo still running.
- Four messages committed once and rendered once per participant. Both
  selected sender export batches completed three bounded attempts. Chromium
  marked all six as aborted.
- An exact Grafana lookup during each paused window found neither selected
  terminal. Two reads following restoration found two then three identical
  copies of the early terminal and three copies of the late terminal. The
  application message itself remained unique. Both healthy sender/API graph
  bookends were exact.

Run `python -m tools.qa.tracing_flow.collector_outage.flow`.

## Queue reaches the configured limit

- A calibration cycle established the failed-enqueue series on the actual
  exporter before the measured window. The queue drained afterward.
- The measured cycle sent up to 138 synthetic requests of 512 spans, with
  the two fixture endpoints bound to loopback. After 132 requests the
  configured 128-batch limit was reached. The queue still showed 128/128 at
  the authenticated browser delivery checkpoint, with 2128 additional spans
  reported as failed to enqueue. Four messages committed and rendered once
  per participant. Grafana matched both healthy graph bookends.
- A separate pinned-runtime check measured size 0/128 and 2048 failed spans
  before the challenge, then size 128/128 and 4096 failed spans under pressure.

Run `python -m tools.qa.tracing_flow.queue_pressure.flow`. Both runs closed
their owned stacks successfully. Deployed and packaged native acceptance
remain open in #662.
