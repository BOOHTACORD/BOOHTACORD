# Browser relay and Grafana readback · #662 · 2026-12-11

Isolated QA. Application and Go API handler at 75771632ac8488d9066f798d98586e130e0d353f.
The candidate adds test instrumentation only. Playwright 1.63.0, Chromium
153.0.8010.12, Web tracing SDK 2.11.0, Go 1.26.4, Collector 0.161.0,
Tempo 2.10.3 and Grafana 13.3.0. SFU and packaged clients were not run.

Reproduce with the [browser and outage profiles](../../tools/qa/tracing_flow/README.md).
The [browser assertions](../../clients/web/tests/tracing_flow/runtime.browser.spec.ts)
use separate contexts with a shared synthetic principal. Vue, the browser SDK,
Go relay, Collector, Tempo and Grafana are real. Business requests, WebSocket
events and video input are synthetic. Counts below describe this run only.

| Scope | Result | Observation |
| --- | --- | --- |
| Browser → relay → Tempo | PASS | 60 sender and 33 receiver records in memory, direct readback of selected records |
| Grafana provisioning | PASS | Dashboard boohtacord-traces and datasource boohtacord_tempo returned the expected UID and type |
| Grafana → Tempo | PASS | Seven exact records plus two provisioning queries. Each record matched one span by visit, flow ID, name, record, attempt and outcome |
| Message send and receive | PASS | One POST with lost response, two rendered histories and distinct visits |
| Realtime recovery | PASS | Connect, session check and reconnect succeeded. [Panel 74](../../docker/observability/dashboards/traces.json) returned one 423 ms recovery via the datasource proxy. Panel 75 stayed empty |
| Screen view | PASS | First attempt timed out, second succeeded for the same flow |
| Scoped privacy and stale batch | PASS | Pending record dropped after reset. Neither stale ID nor message marker appeared in checked responses |
| Collector stopped | PASS | Relay returned 503 within four seconds without acceptance receipt. Health metrics recovered on restart |
| Tempo stopped | PASS | Relay accepted four valid spans and rejected one invalid record. Stored after restart within the 30 s bound. Outage test took 5.55 s |
| Deployed end-to-end acceptance | NOT_RUN | Production roles, real login, cross-account isolation, worker/outbox links, 429, physical media, alerts and rollback remain open |

The same two-context scenario passed on the base in 129.55 s and with the final
Grafana checks in 127.34 s. Both recovery panels were empty before each run.
The two tests of request routing and error handling failed before the reader
was added. All 13 focused tests and strict TypeScript checks then passed.
The probe retains counts only. No raw traces or account identifiers are attached.
