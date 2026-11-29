# Issue661 WS/session implementation and acceptance plan

> Execute inline; preserve previously accepted Auth/NAT behavior.

**Goal:** Accept WS/session quotas, bounded dependency failure/recovery and
truthful roster state on current master; merge only after source-bound CI.
**Architecture:** Reuse original session authorization/flow context and its5s
lookup timeout. Give realtime dependency failures a safe503/Retry-After rather
than generic500. Test real PostgreSQL/API/Caddy/LiveKit, never production.
**Stack:** Go1.26.4/coder-websocket1.8.15, Python3.12, pinned LiveKit/Chromium.

## Packet1: characterize and fix pre-upgrade dependency response

Files: backend/internal/identity/authenticate_session/api/middleware.go,
realtime_unavailable.go, realtime_unavailable_test.go, lookup_timeout_test.go;
contracts/openapi.yaml. Select T010 and RT689-029/028/030 dependencies.

- [x] Baseline f22911e58: lock sessions and request authenticated realtime;
  actual HTTP500 after5.005s/cleanup PASS. Initial unbounded-lookup hypothesis
  disproved: service.go already owns5s. Preserve this timeout and original
  long-lived request context, diagnostics/flow,401,optional auth and other paths.
- [x] Add typed regression for realtime deadline/cancellation/DB error=>503,
  no-store/Retry-After1/no cookie/no error disclosure; invalid session401 and
  other-route500 remain. Run before implementation and retain real RED.
- [x] Add narrow response helper invoked only after Require's credential error
  classification. Keep healthy stream lifetime unlimited by lookup timeout.
- [x] Document HTTP503 REALTIME_UNAVAILABLE before upgrade. Run focused native
  auth/session/connect_session/admission tests and real baseline again.

## Packet2: real WS/session controller

Files: tools/qa/ws_session/{fixture,client,quota,faults,roster,measure,receipt,run}.py,
test_receipt.py, README.md; tools/qa/ws_session/socket_driver/{main,dial,read,close}.go;
tools/qa/ws_session/sfu_peer.mjs. Keep new files<=120lines/leaf<=16production.
Go driver builds named files in backend module context, reusing pinned coder
websocket; no new dependency/module or shipped runtime command is needed.

- [x] Seed only own synthetic sessions/accounts in private PostgreSQL; keep
  cookie/token bytes in memory and driver stdin. Verify normal TLS101/ready.
- [x] Race20same-session=>2/18; race12same-account with independent sessions
  =>5/7;500global limit via100own accounts/3sessions each. At490 race30=>10/20;
  require429 REALTIME_LIMITED/Retry-After1 before upgrade, finite active/rejected
  counters, graceful/TCP close release and reconnect, final baseline0.
- [x]20missing-upgrade/foreign-Origin/invalid sessions must not leak slots.
  Guard CPU/memory/FD/goroutine/DB resources during bounded500socket hold.
- [x] Real DB lock/pause before upgrade=>bounded503/no cookie/no slot; unpause
  and same-instance recovery. Active sockets close1013 on transient DB failure;
  revoke closes1008 and sibling session remains valid. No reconnect storm.
- [x] Run one real data-only LiveKit peer/lease and roster-v2 WS. Confirm actual
  participant, then stop/pause owned SFU: explicit unavailable or retry close,
  never a successful false-empty snapshot. Recover on same API and see the
  participant again; no microphone/camera/screen or media-capacity claim.
- [x] Require healthy WS beyond5s auth budget; source hashes/stability, typed
  finite outcomes, no private payloads/identifiers and verified owned cleanup.
- [x] Add receipt mutation/native-driver regressions before implementation;
  run actual local profile, inspect outcomes, fix observed defects only.

## Packet3: isolated CI profile and review

Files: tools/ci/actual_acceptance/{catalog.py,plan.py,plan-v1.json,session.py,
validation.py}, nearest typed tests and docs/ci/actual-acceptance.md;
product-map exact component companions if a new production path requires them;
evidence/qa/issue661-ws-session-2026-11-29.md.

- [x] Add ws-session profile with own fixed budget/VM/owner namespace instead
  of overflowing existing lifecycle1294/1500s. Select it for realtime/session,
  dependency and harness changes; unknown scope remains fail-closed. Preserve
  all existing profiles, thresholds, release/physical requirements and receipts.
- [x] Native unit/race/Contracts, contract/registry/generator checks and real
  source-bound acceptance; never substitute local DB skips for full CI backend.
- [ ] Review/stage exact files, native preflight before every commit; publish PR.
- [ ] Wait all required CI, independently verify downloaded WS artifact source,
  observations/resource cleanup, then expected-head merge and remote-master
  tree/parent/source checks. Update only WS/session in661; other rows stay open.
- [x] No server deployment or unverified physical/client/media capacity claims.
