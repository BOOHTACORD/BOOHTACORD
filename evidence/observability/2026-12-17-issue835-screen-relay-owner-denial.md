# #835 — Screen telemetry owner access-denial outcome

Date: 2026-12-17. Exact baseline `2378b510c792d62659a6d05d99369de6bc8b9df4`. A real disposable API, PostgreSQL, LiveKit, Collector, Prometheus, Tempo and Grafana exercised the owner screen-telemetry route with three independent authorized Chromium contexts (publisher, selected viewer, unrelated outsider). The publisher used a synthetic changing canvas stream. Automatic browser telemetry requests were intercepted to control the sequence; the controlled requests were sent through the actual API using the respective sessions. Only bounded outcomes, counts and source identities were retained.

## Reproduction

The outsider had a ready realtime connection and submitted a valid envelope to the publisher's lease. Access was blocked, but the actual response was 503 `SCREEN_TELEMETRY_UNAVAILABLE`. Real stored Prometheus attributed this operation to `unavailable`. The declared private route contract specifies 404 `VOICE_PARTICIPANT_NOT_FOUND` for denied ownership. There was no telemetry event delivered to the outsider. In the first probe the expected 404 failed at the denial step (receipt SHA-256 `5c1135c03a911ffc4f5ad37c839ba854fb0b097c47d4953cc039fba6e44d1c5af`). A second fresh baseline completed the whole scenario with the actual incorrect response recorded explicitly, `FAIL_EXPECTED_DENIAL`, receipt SHA-256 `bdc36bbdba7b7731764aa30a8b3ee43910f09f7dc660853cad7f4fe931da179e`.

The concrete screen-viewer-presence PostgreSQL authorizer maps `pgx.ErrNoRows` to `presence.ErrDenied`. The screen-telemetry relay recognized its own `ErrDenied` and a mismatching successful owner, but did not recognize the authority's denial sentinel. The fall-through dependency branch returned `ErrUnavailable`, inducing HTTP 503 and the wrong metric outcome.

## Correction and candidate

The relay owner authorization boundary now recognizes the concrete `presence.ErrDenied` via `errors.Is` and returns the existing relay `ErrDenied`. The current authorization query, owner validation, audience checks, sequence gate, endpoint contract and private response headers are preserved. Other lookup errors keep the dependency-unavailable result.

The focused test uses the real presence authorizer with missing and wrapped-missing database rows plus a dependency-error negative control. Baseline failed with all three stored metric points classified unavailable. After the correction both owner denials are mapped to `denied`, the dependency failure remains `unavailable`, the counter and histogram counts match, and no case reaches the realtime publisher. The screen relay, API, memory gate and presence PostgreSQL Go packages all passed with Go 1.26.4 on Windows. The source catalog check returned 316 records unchanged.

| Actual HTTP case | Baseline | Candidate |
| --- | ---: | ---: |
| Valid sample before any viewer | 204 / no_viewers | 204 / no_viewers |
| Rate-limited sample | 429 | 429 |
| Stale sequence and publication generation | 409 twice | 409 twice |
| Outsider owner lease request | 503 / unavailable | 404 / denied |
| Invalid schema | 400 | 400 |
| Authorized sample with selected viewer | 204 / enqueued | 204 / enqueued |

Candidate worktree SHA-256 `f776a301929fa9406301267b601d3aff1f9dd279cb4c713fd3aab7394b086319`. Actual stored counter and histogram-count values exactly matched the seven requests: `denied=1`, `enqueued=1`, `invalid=1`, `no_viewers=1`, `rate_limited=1`, `stale=2`; no unavailable series. One exact authorized viewer event was observed with changing decoded video (172 frames at checkpoint). The outsider remained realtime-ready and received zero telemetry events. The independent job and source version labels were verified; only the bounded outcome and expected collector/resource labels occurred. Existing Media QoE panel 26/27 expressions executed successfully against this small first observation window and returned empty series, preserving the unobserved distinction for rates/percentiles. Candidate runtime PASS receipt SHA-256 `7ad48fcfad92bb5e62510aa7472a85584710603636839b2075b1688d1cb48204`. Source stability and all four owned-resource kinds cleanup passed for both baseline and candidate.

Production/deployed Grafana, physical screen-quality tests and exhaustive consumer review remain open under #835/#662. This packet preserves the same access-control boundary and fixes the classification of an actual rejected request.

A deeper two-round local Media QoE exercise observed all six positive outcome series at panels 26/27 after cumulative counts doubled. Its first attempt hit a later rate-limit control. The next attempt verified the two data windows but the source-stability check was BLOCKED after creation of this evidence file during the test. The receipt is retained, SHA-256 `c8250f633fdba6f9f4e186d9f8c0fc1e83071618b3b9740922727570e889439c`. That attempt is insufficient for exact-version acceptance; a stable repeat and final PR head check are required.

Stable repeat PASS on worktree SHA-256 `c4ee4dfa62293740cd93ef62b95596ee05dba05058ebf7b9c0dcbb939320f028`, actual two controlled rounds with verified explicit Leave and fresh fixture channel/session. Source identity identical, four exact owner resource counts zero. Both outsider requests 404, zero unauthorized events, one selected-viewer event per round with 211 decoded frames. Stored counter and histogram counts exactly doubled (denied, no_viewers, enqueued, invalid, rate_limited each2, stale4). Actual Media QoE source panel26 rate and panel27 guarded histogram p95 returned six positive outcome series each through Grafana's Prometheus proxy; sample counts are intentionally small and diagnostic. Receipt SHA-256 `a087726cb1789401b73aabe1290bb74b00e5505933253e63df5635c289b6a64d`. The earlier timing failure and blocked source-stability attempt remain retained. Production acceptance remains open.
