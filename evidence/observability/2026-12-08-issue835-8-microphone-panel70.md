# Issue 835 packet 8: exact microphone catalog row and incomplete observations

Status: **PASS for the panel-70 correction** on an isolated pinned stack.
Branch `codex/web-835-signal-consumer`, base
`efa9a75d4a2a123bd0b86853c9aa1c64f53017fe`. Production delivery and GitHub are
**not** touched (read-only); no client microphone audio, capacity profile or
media claim is made here.

Panel 70 ("GLOBAL · Переключение микрофона · audio.input.switch") projected
`.platform,.phase,.result` with no closed-vocabulary predicate. The authoritative
relay handler `backend/internal/observability/ingest_client_traces/audio_input.go`
always stores `platform` (from the validated `X-Client-Platform` header,
allowlisted in `sanitize.go`/`batch.go`) and stores `phase` and `result` only for
their closed vocabularies. A span carrying platform plus a single valid string
therefore reached the table and rendered a `web`/`prejoin` row with no outcome
and no `unknown`. Reproduced in real Grafana and recorded in
`.out/835-codex-preflight/microphone-partial-review.md`; the three real
Go→Collector→Tempo forms are in `.out/835-codex-preflight/audio-relay-runtime.log`.

## Repair applied

Scope is exactly one catalog row, one panel and their tests. Other panels
(69, 71, 72, 73) and the existing producer/relay code are untouched.

1. `docker/observability/dashboards/traces.json`, panel 70 only: the TraceQL
   gained `span.phase =~ "^(prejoin|active|reconnect)$"` and
   `span.result =~ "^(success|fallback|error)$"` inside the existing filter,
   before `| select(.platform,.phase,.result)`. The projection, limit, `spss`,
   transformations and `noValue: unknown` are unchanged. One description sentence
   now states that a span stored with only one of the two closed strings is an
   incomplete observation, that the query yields no row so the panel stays
   unknown, and that the trace itself remains privately searchable in Tempo.
2. `tools/observability/signal_catalog/span_inventory.py`: new
   `AUDIO_INPUT_RELAY_CONTRACT` using the same exact-description scheme as
   `VOICE_DISCONNECT_RELAY_CONTRACT` — exact `attributes_or_labels`
   `['platform', 'phase', 'result']`, `attribute_contract`
   `backend/internal/observability/ingest_client_traces/audio_input.go`, and a
   scope naming both closed vocabularies plus the platform-alone fallback. It is
   applied to the `audio.input.switch` row only. `delivery` is not overridden, so
   `runtime_status` stays `NOT_RUN` per `tools/observability/signal_catalog/delivery.py`.
3. `docs/observability/signal-catalog.json` regenerated with
   `python -m tools.observability.signal_catalog.build` → `signals=314`. Against
   the pre-regeneration snapshot
   (`.out/835-codex-preflight/catalog-before-835-8.json`) the diff is a single
   hunk at line 12282: the `audio.input.switch` row's `attributes_or_labels`,
   `attribute_scope` and `attribute_contract`. No other row, no `delivery`, no
   count change.
4. Tests: a one-row generator regression
   (`test_audio_input_switch_row_carries_relay_contract_not_flow_core`), the
   static panel test, and the registered runtime test.

## Verification

Stack: `grafana/tempo:2.10.3`, `otel/opentelemetry-collector:0.161.0`,
`grafana/grafana:13.3.0`, isolated compose project `boohtacord-835-8-render` on
loopback only (Collector 14328, Tempo 13210, Grafana 13010 — all verified free
before start). The concurrently running `boohtacord-tracing-qa-*`,
`boohtacord-native-qa-*`, `boohtacord-local-qa-*`, `boohtacord-issue835-grafana-qa`
and `boohtagram-*` stacks were not touched. The final dashboard source was
bind-mounted read-only into Grafana, so the rendered panel is the actual working
tree, not a copy.

| Check | Result | Scope |
| --- | --- | --- |
| Baseline before edit | PASS 27/27 | Catalog and trace-dashboard modules on the pre-edit tree. |
| Generator one-row regression RED | PASS | With the `audio.input.switch` contract application removed again, the new row test failed (1 failure of 3, exit 1) printing the old flow-core listing `session.id`, `app.flow.*`, `app.provenance`, `app.client.version`, `app.media.session.id`. The application was restored and the file hash re-verified as identical to the final value below. |
| Generator one-row regression | PASS 6/6 | `tools.observability.signal_catalog.test_span_inventory`. |
| Static dashboard line | PASS 45/45 | The `ci-contracts.yaml` trace_dashboard + trace_queries + tracing_flow module list on the final source. |
| Static catalog/delivery line | PASS 56, skipped=1 | Telemetry delivery, probe metrics, publish, private link and signal-catalog modules; the skip is pre-existing. |
| Catalog build --check | PASS exit 0 | `signals=314; source inventory only; runtime verification is separate`. |
| Contracts gate | PASS | `verify-contracts.ps1`: 30 tests OK, OpenAPI 3.1 lint OK, parity OK (138 public operations, 4 private exclusions). Run for CI readiness although no `contracts/` path changed. |
| Registered runtime test | PASS 2/2 | `python -m unittest tools.qa.trace_queries.audio_input_dashboard_runtime -v`, 34.557s, `TRACE_DASHBOARD_RUNTIME=1` against the owned stack on the exact final source. |
| Real Grafana render, incomplete only | PASS | `/d-solo/boohtacord-traces/boohtacord-traces?orgId=1&panelId=70`. |
| Real Grafana render, complete | PASS | Same URL after the runtime test seeded all three combinations. |
| Neighbour panel intact | PASS | Panel 69 rendered its own RNNoise row. |

Phase 1 — both incomplete shapes only (`.out/835-codex-preflight/qa835-8/inject.py incomplete`):
ordinary `{ name = "audio.input.switch" }` search found 2/2, the final panel
query selected 0/2. Grafana rendered the panel title with one row and exactly
one `unknown` cell; headers were `Start time, Span ID, Duration`, i.e. no
`platform`/`phase`/`result` column, because no row survived.

Phase 2 — after the registered runtime test seeded `web/prejoin/success`,
`android/active/fallback`, `windows/reconnect/error`, both incomplete shapes
again, a foreign RNNoise `voice.audio.sample` and a spoofed-service span.
Grafana rendered headers `Start time, platform, phase, result, Span ID,
service.name, Duration` and exactly three data rows:

| platform | phase | result | service.name |
| --- | --- | --- | --- |
| windows | reconnect | error | boohtacord-windows |
| web | prejoin | success | boohtacord-web |
| android | active | fallback | boohtacord-android |

`unknown` cell count was 0. Both incomplete shapes, the RNNoise span and the
spoofed-service span were absent from the rendered table.

Neighbour check: `/d-solo/...&panelId=69` still rendered its single RNNoise row
(`client.platform=web`, `noise.status=active`) with 0 `unknown` cells, so the
earlier GLOBAL panel is intact.

Grafana console reported 18 errors, all
`SceneVariableSet updateAndValidate` / `runRequest.catchError`
"Scope for tag … not found" for the dashboard template variables
(`user.id`, `session.id`, `app.visit.id`, `app.flow.id`, `app.flow.name`,
`app.flow.outcome`, `app.media.session.id`, `app.client.version`,
`service.version`) against synthetic data that carries none of them. None
originates from panel 70's query or from the Tempo datasource.

## Limits

This session is text-only, so no screenshot was visually inspected; the
assertions above are DOM/ARIA extractions from real Grafana 13.3.0 and real
Chromium against real Collector→Tempo data. The synthetic telemetry is
disposable and isolated — it does not prove production delivery, real client
microphone audio, audibility or any capacity profile. Production delivery and
the remaining #835 consumers stay open.

## Final source identity

SHA-256 (uppercase) of the verified working tree:

| File | SHA-256 |
| --- | --- |
| `docker/observability/dashboards/traces.json` | `74A595ED75C8BA30751FE6AAD2DAEEF7A587B0BA030A4E82879031991758ECA2` |
| `docs/observability/signal-catalog.json` | `CF5FF3654AB796853EE0642422299DA1FC6A9FA341BC2A1B0866F93C78A3566C` |
| `tools/observability/signal_catalog/span_inventory.py` | `CFA1D3DD27409A12EB1A896DC47058E5B3173D226F6F0449B7755FAE7FA61F88` |
| `tools/observability/signal_catalog/test_span_inventory.py` | `7EC8C3C0006BE4BD4E3BD85A628FC773FF74EBC269C62A129F73B15E529E59F1` |
| `tools/verify/trace_dashboard/test_audio_input_dashboard.py` | `0C69E62DD1395F6711BC47007E0A01423EEEE51CF49BA8B0C32A35F590628EDE` |
| `tools/qa/trace_queries/audio_input_dashboard_runtime.py` | `5D93E0D392A4B1612F4AEFA820D71F974DD8AB8EBD5EF0C1C162482447D20D82` |

## Cleanup

`docker compose -p boohtacord-835-8-render … down --remove-orphans` removed the
three containers and the `boohtacord-835-8-render_default` network; the project
declares no named volume. A follow-up `docker ps -a` inventory confirmed no
`boohtacord-835-8-render` container remains and every other task's stack stayed
up. Scratch stack files stay under the gitignored `.out/835-codex-preflight/qa835-8/`.
