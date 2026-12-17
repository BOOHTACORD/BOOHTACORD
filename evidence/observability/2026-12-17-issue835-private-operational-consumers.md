# #835 — Private operational consumer review

Date: 2026-12-17. This packet reviews the 30 previously `consumer_needed` private metric rows observed in the isolated roster-startup readback. The source inventory records explicit operator documentation and preserves separate evidence of delivery.

## Stored observations used for review

| Source commit | Scope | Result and receipt SHA-256 |
| --- | --- | --- |
| `039cdbded4b2794a0c002c1080260e855ad35f6b` (#980) | Real API, Collector and independent authorized QA-only private Prometheus scrape. 88 of 120 private catalog records observed. All 30 reviewed records had at least one stored series. | PASS, `8b125303feb2851575e31501dfa7ae2ada0b35c0468172bf74906b954c4053dd` |
| Same source | Manual producer/consumer review of the 30 observed rows. Existing operator references established 16 roles; 14 were retained as consumer-needed with proposed actions. | PASS source review, `505adcb56a6115ab5f0ab31f9705889308448a39a411db182d4da6489aa55f66` |
| `514b39391675727273ca1bebfb7d5bee48af41d3` (#981) | Actual private stored catalog health, valid 1 → 0 → 1 at the same retained revision 49. Timestamp advanced and public policy stayed identical. | PASS, `ac0342e6d0843bf9ea6cb1db502125d79c3a1890fca849b9dbf7e666d271bdd1` |
| `e3e8c99fc5b36e3ff469a604e33358a2f79f1b63` | Real Web realtime recovery with session-check failure, same-session recovery and one missed-message replay. | PASS, `fc9de37f0b9a95b77978e811a7fdb4fbd9be61a93b7063238f850e12a7af0f1a` |
| Same source | Real 72.2 s Collector pause; four committed messages; two logical terminal spans absent during pause, each stored in three identical copies after recovery. | PASS scenario; production deduplication NOT_RUN, `d34e0dc1aea5751152e98dc8b37f89b1631c6ca56d0c53b96ecbcb6bd63719ea` |

All listed runtime receipts preserve source stability and exact owned resource cleanup. Stored private metrics came from a disposable QA scrape. Production private scrape, operator use and Grafana deduplication remain NOT_RUN. The original source identity and individual receipts are retained locally without personal or access-bearing identifiers.

## Consumer classification

| Operator role | Rows | Source reference |
| --- | ---: | --- |
| KDF admission and work diagnostics | 7 | `docs/runbooks/password-kdf-admission.md` |
| Account admission and completion | 6 | `docs/runbooks/login-account-admission.md` |
| Independent login failure-budget reservation | 2 | Same runbook, new bounded decision/completion guidance |
| Realtime migration capability mirror | 2 | `docs/observability/incident-signals.md`; Incidents panels 26/27 use the OTLP job |
| Realtime event stages | 1 | `docs/observability/incident-signals.md` |
| Private connection, quota, ready, write, revalidation | 7 | Same guide, new private counter and histogram semantics |
| Private RoomService snapshot success | 1 | Same guide, new no-observation/empty-room guidance |
| Client catalog validation/freshness | 4 | `docs/architecture/client-updates.md` (#981) |

The generator applies `operational_only` to these exact transport/name pairs only, after direct dashboard/alert consumer detection. Unknown names still require review. The traced Collector pause also established the runbook guidance to match identical `(trace ID, span ID)` copies and examine separate attempt/trace identity for action retries. Sampled trace tables are diagnostic evidence; aggregate counters remain the source for rate/SLO measurement.

The source catalog has 316 records: 142 declared consumer, 30 operational only, 90 consumer-needed and 54 potentially unused. A structural comparison confirmed exactly 30 `consumer_review` changes; all producer, destination, attributes, units, consumer and delivery fields are identical. Every source inventory delivery status remains NOT_RUN. No endpoint, label, query threshold, dashboard, alert or delivery config changed in this packet.

The remaining 90 consumer-needed and 54 potentially unused entries, production source-to-store delivery, historical semantic inventory and physical/platform acceptance retain their separate open actions. This packet does not complete #835 or #662.

On base `c2c072f1e15abb5e6a32461adabe83b0ab28f23a`, the focused 35 catalog and dashboard verifier tests passed, catalog build check returned 316 records, and the structural comparison again confirmed exactly the intended 30 consumer-review changes. The test packet uses the exact observed names and includes unknown-name, alternate-transport and direct-consumer precedence cases.
