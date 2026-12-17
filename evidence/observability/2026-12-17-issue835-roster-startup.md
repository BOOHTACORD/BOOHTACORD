# #835 — Roster startup metric delivery

Date: 2026-12-17. Source baseline `be0fac57ebc9fb220575263a2adf5c9951bdd75b`.

## Observed defect

The API created the HTTP metrics recorder before starting the OTLP metric provider. The recorder initialized bounded roster outcome counters with explicit zero increments while the global provider was still inactive. Private registry initialization succeeded. The deferred OTLP observable gauges exported, but the eager zero increments did not survive provider startup.

Reproduction used the actual built API, PostgreSQL, Redis, LiveKit, Collector 0.161.0, Tempo 2.10.3, Prometheus 3.11.2 and Grafana 13.3.0. Two separately opened authenticated roster WebSockets received `voice.roster.unavailable` after the owned SFU was stopped. After restart another authenticated WebSocket received `voice.roster.snapshot`. API metrics were also scraped through an independent QA-only private job in the isolated network. No production config was edited.

The stored OTLP `initial_total`, `delivery_total`, `refresh_total` and `subscribers` series were missing at idle. Private Prometheus contained their explicitly initialized zero series. After two unavailable initial frames, the stored OTLP initial and delivery counters each held `unavailable=2` and still lacked the success label. The unchanged blackout predicates both returned an empty vector. The intended alert could not enter its five-minute pending state from those observations.

The source-bound baseline probe result is FAIL, SHA-256 `ff65d514e9c4adaa7cd588d754f36ba54c0cc7965484d3a2747ffb16703cd274`. Both source stability and exact owned cleanup passed. The source matched the baseline SHA.

## Fix and candidate

Database pool metrics are created early because the pool needs observation before installation lookup and telemetry startup. The existing HTTP recorder is constructed after provider startup by the runtime observability owner. Existing collector registration, shutdown order, fail-open provider handling, private exposure and alert expressions are preserved. No schema, labels, thresholds or pipeline changes.

| Stored observation | Baseline | Candidate |
| --- | --- | --- |
| Idle roster counter outcome series | Missing OTLP | All initialized zero; both scrape jobs verified |
| Two unavailable first frames | Both counters 2; success series absent | Both counters 2, success 0, failure 0 |
| Initial and delivery blackout predicates | Empty, empty | One result each |
| First successful snapshot after SFU restart | Success 1 | Success 1 and both predicates empty |
| Idle blackout predicates | Empty, empty | Empty, empty |

Candidate runtime probe PASS on the baseline plus the reviewed implementation and regression diff, worktree SHA-256 `65ff15ddba4b5c0c4d0b6a6cd9fd6177128d028cf62175e961250e0b31ab029f`, receipt SHA-256 `309cc9f262f471dbeea101dd6fbd0a4a778db2340c56968f719172381f918914`. The two independent store jobs matched in each phase for bounded roster counters. No summing of the mirror and private scrape was used. Source identity was unchanged throughout each run. All exact owned containers, networks, images and volumes were independently absent afterward.

Focused runtime regression `TestRuntimeObservabilityExportsIdleRosterCounters` observes an actual OTLP provider flush before any request. Five affected Go packages passed on Linux with Go 1.26.4. The catalog check (316 records), 36 focused verifier tests, four alert and 17 dashboard PromQL rules, and all six existing alert fixtures passed.

Runtime predicate evidence is local and source-bound. Sustained five-minute alert firing, production Grafana readback and production rollout remain separate acceptance actions. This patch does not close #835 or #662.
