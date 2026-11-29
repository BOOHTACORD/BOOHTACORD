# Issue661 uploads/access implementation and acceptance plan

> Execute inline under repository SKILL.md. User authorized implementation,
> isolated verification, CI, merge and issue update; do not stop for handoff.

**Goal:** Accept the complete uploads/access row on current master, fix proven
security defects and merge only with source-bound green CI.
**Architecture:** Keep existing streaming/storage/rate/quota/ACL behavior.
Propagate the authenticated session digest to the atomic metadata commit if
real replay confirms late uploads survive revoke. Use only owned PostgreSQL,
API, full production Caddyfile/TLS and disposable tmpfs; separate4910/4920
ports avoid other QA. No SFU/Redis/egress or production endpoint is needed.
**Tech Stack:** Go1.26.4/pgx5, Python3.12.15, PostgreSQL17.6, Caddy2.10.0.

## Packet1: current behavior and atomic session authorization

T-044 depends on T-040/T-041; read REQ-STORAGE01/02/03 and DM/security ACL.
Exact edges: app/storage_routes/storage_routes.go -> upload_text_attachment
and upload_direct_message_attachment -> stage_upload/write_upload ->
finalize_staged_{text,direct_message}_attachment/postgres/repository.go.

- [ ] Build a clean Linux clone at f008dc2e40300eb026b39767990bb79cf705b27e.
  Preserve every other worktree/foreign resource. Run nearest storage tests
  and retain current results before source changes.
- [ ] Start an owned isolated4910TLS/4920API fixture with private PostgreSQL
  and8GiB tmpfs. Send a multipart preamble plus8192bytes, wait for actual
  25000000byte reservation, POST logout from a second connection, then send
  EOF. Record real status, session state, metadata/file counts and cleanup.
  Probe both text and participant-owned DM; unknown result stays FAIL/BLOCKED.
- [ ] Write focused failing native tests for the confirmed failure. Preserve
  normal/invalid/blocked/archived/DM-nonparticipant behavior and first RED.
- [x] Confirmed real text/DM uploads survive successful logout:201/new row.
  Real PostgreSQL regressions first produced16denials wrongly accepted; no skips.
- [ ] Add storage/authorize_upload_commit with authenticated-context digest
  ownership and a shared atomic SQL session CTE. Keep domain DTO/API signatures
  unchanged. Finalize repositories join the exact active session, lock the user
  before its session and recheck after any row-lock wait. Preserve original
  target checks and safe404 mapping; rollback staged/moved files on denial.
- [ ] Test revoke/expiry/idle/deletion/wrong session/missing or mismatched
  principal/sibling session and actual row-lock interleavings. Normal upload
  remains201; account/DM/channel ACL and request context are preserved.
- [ ] If active revoke leaves resources until15min, implement bounded session
  observation only if the real test requires it; reuse original context/body
  cancellation and typed causes, never detach a healthy upload deadline.

## Packet2: complete isolated upload/security matrix

Create tools/qa/uploads_access as focused fixtures/client/seed/admission,
stream_limits/access/receipt/run/native modules, with child leaf for a native
bounded HTTP driver if needed. Max120lines/file and16production/direct tests.

- [ ] Admission: default2/account and16/global held-body concurrency, mixed
  text/DM routes, correct429/Retry-After, graceful/abort cleanup and retry.
- [ ] Rate: default10/account,200/logical source and5000/global per300s.
  Use seeded independent accounts and trusted private API sources; production
  Caddy must retain normal source handling. Verify no before-body admission
  on failures, no eviction/reset within window, decreasing retry and actual
  300s recovery. Restart only between independent families, not inside window.
- [ ] Bytes: exact25000000 succeeds and25000001 rejects413 for text/DM;
  chunked/unknown length cannot bypass. Truncated/malformed/cancelled streams
  leave no metadata/staging files or reservations. Preserve existing data.
- [ ] Time: real idle60s ->408 UPLOAD_TIMEOUT and bounded connection close;
  real15min maximum with regular bounded progress ->408 without leaked slots.
  Run absolute timer on a second fixed4930/4940 fixture concurrently with
  other cases when needed; do not fake time or shorten production limits.
- [ ] Capacity: real limited tmpfs/atomic reservations ->507 and clean recovery;
  preserve the existing single-writer and reserve max(2GiB,10%) contract.
- [ ] ACL: unpublished attachments unreadable; intended message publication
  grants only the correct target, never wrong DM/text association; stranger
  and administrator cannot read DM/download/preview/search or publish stolen
  attachment IDs. Check normal text access, message deletion, hard archive and
  explicitly supported readonly archive behavior using the actual contracts.
- [ ] Midstream revoke/account block/channel archive/DM peer block cannot
  commit metadata or leave files. A sibling valid session still works.
- [ ] Require finite statuses/counters/resources, no private identifiers,
  cookie/token/body output, exact source hashes/stability and owned cleanup.
  Add meaningful receipt omission/unsafe-success mutations before controller.

## Packet3: CI and final gate

Exact companions: tools/ci/actual_acceptance/{plan.py,plan-v1.json,catalog.py,
session.py,validation.py}, component_receipts/history.py, direct profile tests;
source-only network-routing metadata and product-map bindings only if needed.

- [ ] Add explicit uploads-access profile everywhere, including archive enum.
  Choose a bounded budget covering real900s maximum and300s rate windows;
  keep existing profile budgets/captures/release/physical guards unchanged.
  Runtime workflow already has35min bound; avoid expanding old profiles.
- [ ] Test safe_json against the actual public report (per_account/per_source
  quota keys, never sensitive session numeric field). Test multi-archive
  selection/fan-in with original attempts and negative source/run/tamper cases.
- [ ] Native focused/race, actual real-stack matrix, native Contracts and
  contract verifier if contract changes. Full hosted Go DB must have zero skips.
- [ ] Review exact paths/sizes/status, native preflight before every commit,
  ready PR and full selected CI. Diagnose primary failures, preserve original
  FAIL; bounded infra retries never weaken assertions or identity guards.
- [ ] Download the official uploads artifact, verify SHA256/complete matrix,
  source/run/attempt/cleanup/budget and hashes against final commit. Expected-
  head merge, then remote master parents/tree/source verification and clean Git.
- [ ] Update only uploads/access in661. Keep outage/fault open, including any
  unresolved earlier fanout fault; no manual server deployment or physical/UI
  acceptance claim. Queue a narrow public KB proposal after verified merge.
