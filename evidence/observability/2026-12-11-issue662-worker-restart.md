# Durable SFU revocation and worker restart · #662 · 2026-12-11

Application source 2f72debdabc638eb1a2b0c9c6c86259cdf41e3d8 with QA-only changes.
Go 1.26.4, PostgreSQL 17.6, LiveKit 1.13.7, Collector 0.161.0, Tempo 2.10.3,
Grafana 13.3.0. All services ran in an isolated Compose project on loopback.
Use the [worker profile](../../tools/qa/tracing_flow/README.md) with the
Grafana URL set. A skipped case provides no evidence.

| Check | Result | Observation |
| --- | --- | --- |
| Committed cause | PASS | Reclaim after simulated claim expiry preserved the cause |
| Failed transaction | PASS | Injected audit rejection left the lease active and no outbox row |
| First dispatch | PASS | Injected HTTP 503 left one pending attempt after the child exited |
| Real backoff | PASS | Early claim returned nothing. Database delay elapsed without rewriting the due time |
| Second process | PASS | Separate process loaded the isolated schema, called LiveKit and recorded participant_absent |
| Completion | PASS | Two attempts, completed timestamp, no claim token or error, no third delivery |
| Tempo | PASS | Both attempts were separate roots linked to the exact original trace and span |
| Grafana | PASS | The Tempo datasource proxy returned the same graph with retry/failed and participant_absent/success |
| Corrupt link | PASS | Changing one bit of the linked trace ID in a local response proxy failed the check while direct Tempo passed |
| Production and physical media | NOT_RUN | No live participant, deployment or device audio test |

The [process test](../../backend/internal/voice/kick_voice_participant/postgres/worker_restart_runtime_test.go)
ran in 17.39 s. Each child runs the production dispatcher once in a test binary.
This exercises a clean process boundary between attempts. It does not simulate a
crash mid-transaction or a restart of a deployed service. A second graph from
the existing in-process scenario provided an independent check. Twelve readbacks
covered two graphs, three spans each and two sources. No trace IDs are published.

The [browser run](2026-12-11-issue662-browser-grafana.md) used a separate fixture.
A single authenticated browser-to-worker journey remains open.
