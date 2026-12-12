# Server WebSocket ready traces · #835 · 2026-12-11

Base 8ae28bcb70db7fc606d6e67cae0b00aa6a62a889. Local isolated QA only.

Panel 77 in the collapsed realtime row of boohtacord-traces queries sampled API
realtime.connect.ready spans. It starts after upgrade and roster acquisition.
Success covers server writes including applicable replay and presence.
It cannot prove client receipt, voice recovery, total attempts or availability.

## Source and controls

- The six new panel tests failed against the base dashboard and catalog.
- 55 trace dashboard and 52 signal catalog tests passed on the candidate.
- The generator check preserved 314 signals. Ten flowstage.Begin producers now
  include shared Begin/End attributes. Only realtime.connect.ready gained a
  consumer. The shorter realtime.connect did not gain panel 77.
- Go tests passed for internal/realtime/connect_session,
  internal/observability/flow_stage and internal/observability/start_tracing.

## Isolated runtime

A local Go test overlay exercised the real WebSocket handler with a synthetic
principal, always-on tracing and a test service version. The original source
already emitted the outcomes. Collector 0.161.0 forwarded them to Tempo 2.10.3.
Grafana 13.3.0 used the repository dashboard and datasource.

| Exercise | Result |
| --- | --- |
| Empty store | No matching rows |
| Ready while socket remained open | success / none |
| Replay session denied | rejected / permission_denied |
| Interrupted ready write | failed / dependency |
| Early roster failure and denied Origin | No additional ready rows |
| Wrong service, name, stage, schema, provenance or record | All six stored, all excluded |

Chromium displayed the three outcomes, reasons and qa-ready-v1 without IDs.
With populated dropdown tags the query returned HTTP 200 without API errors.
Sparse fixtures can still trigger unrelated dashboard variable warnings.
No production deployment, rollback, physical client or full #662/#835 acceptance
was tested by this probe.
