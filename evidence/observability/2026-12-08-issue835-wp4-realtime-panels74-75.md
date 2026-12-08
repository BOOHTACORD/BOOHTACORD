# Issue 835 WP4: realtime reconnect operator panels 74/75

Status: **PASS for the panels-74/75 acceptance** on an isolated pinned stack.
Branch `codex/web-835-signal-consumer`, base `efa9a75d4` (merge of #894) plus
the accumulated uncommitted #835 edits, preserved byte-for-byte. Production
delivery and GitHub are **not** touched (read-only); no client reconnect,
capacity or media claim is made here.

## Scope

The WP4 realtime item of issue #835 asks for ready/upgrade/silence/recovery/TTR
with a version binding and separate series for completed socket recoveries and
failed attempts. Packet 835-15 prepared the change; packet 835-16 (this record)
completed the live acceptance.

- `docker/observability/dashboards/traces.json`, collapsed GLOBAL row 76 with
  two identity-free table panels:
  - **Panel 74** "GLOBAL · Восстановление realtime · completed socket
    recoveries (TTR)": terminal `realtime.reconnect` records with
    `.app.flow.outcome = "success"`, projecting outcome, `app.realtime.trigger`,
    `app.flow.reason`, `app.flow.stage`, `app.flow.attempt`,
    `app.realtime.recovery.duration_ms`, `app.client.version`,
    `client.platform`; a `Ready recovery` override (unit `ms`) names the TTR
    column; `noValue: unknown`.
  - **Panel 75** "GLOBAL · Восстановление realtime · failed / timeout
    attempts": `.app.flow.outcome =~ "^(failed|timeout)$"`, the same bounded
    projection minus the recovery-time column — a failed attempt carries no
    measured TTR.
- Expected shutdowns (`cancelled`/`rejected`/`superseded`) are deliberately
  absent from both panels (panel 50 owns them per user); a first
  `realtime.connect` is not a recovery; non-terminal records are not attempts.
  A later successful recovery cannot hide a preceding failure.
- Supporting changes: catalog regeneration, the static panel test
  `tools/verify/trace_dashboard/test_realtime_reconnect_dashboard.py`, the
  registered runtime test
  `tools/qa/trace_queries/realtime_reconnect_dashboard_runtime.py` and the
  `ci-contracts.yaml` module-list update.

## Verification

Stack: pinned `grafana/tempo:2.10.3`, `otel/opentelemetry-collector:0.161.0`,
`grafana/grafana:13.3.0`, isolated compose project `boohtacord-835-15-qa` on
loopback only (Collector 24318, Tempo 23200, Grafana 23000). The dashboard
source was bind-mounted read-only into Grafana, so the rendered panel is the
actual working tree, not a copy. The concurrently running
`boohtacord-tracing-qa-*` and `boohtacord-issue835-grafana-qa` stacks were not
touched.

| Check | Result | Scope |
| --- | --- | --- |
| Static dashboard line | PASS 52/52 | `ci-contracts.yaml` trace_dashboard + trace_queries + tracing_flow module list on the final source; fresh 835-16 run (`.out/835-16/static-line.log`). |
| Static catalog/delivery line | PASS 56, skipped=1 | Telemetry delivery, probe metrics, publish, private link and signal-catalog modules; the skip is pre-existing; fresh 835-16 run (`.out/835-16/catalog-line.log`). |
| Catalog build --check | PASS exit 0 | `signals=314; source inventory only; runtime verification is separate` (`.out/835-16/catalog-build.log`). |
| Contracts gate | PASS | `verify-contracts.ps1`: 30 tests OK, OpenAPI 3.1 lint OK, parity OK (138 public operations, 4 private exclusions); fresh 835-16 run (`.out/835-16/contracts.log`). Run for CI readiness although no `contracts/` path changed. |
| Registered runtime suite | PASS 25/25 | Packet 835-15 log `.out/835-15/runtime-full.log`, 480.669s, `TRACE_DASHBOARD_RUNTIME=1` against the owned stack. Code identical since: `traces.json` mtime 15:42 precedes the log 15:54 and `git status` is unchanged. Includes the three realtime reconnect runtime tests (separate series, expected exclusions, bounded projection + measured TTR). |
| Web F1 suite | PASS 162/162 | Packet 835-15 log `.out/835-15/web-tests.log` (`npx vitest run src/realtime src/telemetry`), code identical since. |
| Go relay contract | PASS 1/1 | Packet 835-15 log `.out/835-15/go-tests.log` (`TestRealtimeTriggerRejectsUnboundedPrivateValues`), code identical since. |
| Live dashboard provision | PASS | Fresh 835-16 run `.out/835-16/live-panel-check.log`: dashboard `BOOHTACORD | Traces` loads, row 76 collapsed with children [74, 75], `boohtacord_tempo` health OK, live panels 74/75 equal the working tree. |
| Seeded controls + panel queries | PASS 28/28 | `.out/835-16/verify_render_controls.py` → `render-controls.log`: six labelled controls stored with bounded fields; panel 74 includes `recovered_web`/`recovered_windows` and excludes failed/timeout/cancelled/first-connect; panel 75 the inverse; the windows row is bounded with TTR `41500`; the failed row carries no recovery time. |
| Real browser render | PASS 23/23 | `.out/835-16/browser_smoke.cjs` → `browser-smoke.log`, real Grafana 13.3.0 + Chromium via Playwright, DOM assertions. |

Browser smoke observations, recorded as DOM assertions (Grafana 13 renders
table panels with ARIA roles rather than `<table>` elements):

- Panel 74 headers were exactly `Start time, app.flow.outcome,
  client.platform, app.client.version, app.realtime.trigger, app.flow.reason,
  app.flow.stage, app.flow.attempt, Ready recovery, Duration, Span ID,
  app.flow.record` — no user, session, visit, flow, participant or room field.
  (`select()` also returns the attributes the query filtered on, the superset
  already noted in the runtime fixture.)
- 26 rows rendered, every one `success`: the two seeded recovery controls plus
  the runtime suite's own recovered rows in the window. The windows control row
  rendered `heartbeat_silence` / `resume_recovery` with `Ready recovery`
  `41.5 s`; the web control row rendered `socket_error` / `none` with `3 s`.
  The `ms` unit override renders the stored bounded string as a duration; the
  API-level check above confirms the stored value is the string `41500`.
- Panel 75 rendered 15 rows, every one `failed` or `timeout`, with no
  `Ready recovery` column; the `failed_socket` (`socket_error`) and
  `timeout_ready` (`ready_timeout`, android) control rows were present.
- The `cancelled` control and the first `realtime.connect` rendered in neither
  panel; the runtime suite's `rejected`/`superseded` spans likewise stayed out.
- A past window older than any data on the stand (`now-3h..now-2h`) rendered
  zero rows with an unknown/no-data state — never a measured zero.

Three harness defects were found and fixed while producing this evidence (not
product defects):

1. `verify_render_controls.py` first version compared absent OTLP keys as
   `None` instead of an empty set and omitted the Grafana basic-auth header,
   producing four spurious FAILs and one 401; fixed, rerun 28/28.
2. The first browser-smoke version used the d-solo route for the empty-window
   check; d-solo ignores `from`/`to`, so that check moved to the
   `/d/...viewPanel` route, which honours them.
3. The first smoke expected raw `41500`/`3000` cells; the unit override renders
   `41.5 s`/`3 s`. The viewPanel route also virtualizes table columns
   horizontally (its DOM held 9 of 12 headers), so the render checks run on
   d-solo, which renders every projected column. Final run 23/23.

## Limits

- Synthetic disposable telemetry on an isolated stand. This does not prove
  production delivery, real client reconnects or any capacity profile; the
  catalog `delivery.runtime_status` for these rows stays `NOT_RUN`.
- No screenshot was visually inspected; this session is text-only and the DOM
  assertions above are the evidence.
- Production / WP5 (staged deploy, Grafana readback, 15m/6h/24h windows,
  rollback attestation) remain external gates; parent issue #835 stays open.
- Mixed-version rollout: the API relay must be deployed before clients emitting
  `app.realtime.trigger` / `app.realtime.recovery.duration_ms`; an older relay
  drops them (documented in `docs/observability/README.md`).
- Preflight (packet 835-15, `.out/835-15/preflight.log`) returned
  `COMMIT_BLOCKED` pending manual applicability attestation; no commit was made
  in these packets.

## Cleanup

Removed after acceptance, by exact compose project only: containers
`boohtacord-835-15-qa-grafana-1`, `boohtacord-835-15-qa-collector-1`,
`boohtacord-835-15-qa-tempo-1`; network `boohtacord-835-15-qa_default`; volume
`boohtacord-835-15-qa_tempo-data-835-15`. A follow-up inventory confirmed no
`boohtacord-835-15` container, network or volume remains, and the other
task's stacks (`boohtacord-tracing-qa-*`, `boohtacord-issue835-grafana-qa`)
stayed up.