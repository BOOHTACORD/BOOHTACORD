# Issue #835 server operation stages — 2026-12-18

**PASS — isolated authenticated product state, stored Tempo and Grafana.**

The base commit is `eb7e6d423441435e640e7781e46fa159f75fa850`. The tested source tree was
`22ca88d95fdbd78f1d339cc93cdbb847cecc27c2` before the display-only formatting adjustment. The
final display source tree is `77c01fe9f566da6aa907659c3dfe484068ef0b40`. The source identity
matched before and after the disposable stack. The pinned Go API, PostgreSQL,
TLS gateway, LiveKit, Collector, Tempo and Grafana served three Web
1.0.56 browser contexts. Production and physical acoustic
acceptance were NOT_RUN in this packet.

## Reproduced defects and fixes

- Expected 404 for an unavailable text/DM destination left `message.store`
  failed/dependency, while the parent correctly classified permission denial.
  Both PostgreSQL call sites now record rejected/permission_denied with
  `app.storage.result=rejected`. Genuine database faults retain failure.
- Closing an occupied voice channel disconnected both Web peers and wrote
  both notifications, but two durable SFU revocations remained claimed.
  Earlier exact runs retained pending=0, confirmed=0, two claims and an
  approximately 5s failed RemoveParticipant call. Persisting retry with the
  expired context failed. The worker now bounds durable confirmation/retry
  and unattempted-claim release independently of the canceled operation.
  Only a successful private RoomService presence read can confirm an empty
  room before removal. Failed presence reads do not manufacture absence.
  A failed retry write emits `retry_persist_failed`. The actual PostgreSQL
  temporary-table test proved that the exact release statement changes only
  the matching lease/claim pair, releases its claim, decrements its unattempted
  count and preserves the retry schedule and old error. Rows with another
  token, completed rows and omitted rows stayed intact. The transaction was rolled back.
- Fresh Tempo returned zero rows for structural parent/descendant queries
  despite ten matching HTTP roots and 18 stored message children. Both child
  queries independently returned all expected spans. The six request-stage
  producers now copy only the bounded claims validated against the current
  authenticated diagnostic binding. Unbound, ambiguous or unknown claims
  remain absent. Client claims remain scoped to those request stages. The optional
  filters use explicit spanset branches. The fixture used the repository
  production Tempo query-expression limit of 8192 bytes. Compact queries
  passed all 66 standalone parser requests against pinned Tempo and its
  Grafana proxy, including a concrete combination of every filter.

## Product and stored outcome evidence

| Operation | Exact HTTP results | Terminal spans |
| --- | --- | ---: |
| Text send | 201 committed/replayed, 400, 404, injected 500 | 5 service + 4 storage |
| DM send | 201 committed/replayed, 400, 404, injected 500 | 5 service + 4 storage |
| Voice lease | 201 × 2, 409 × 3 | 5 |
| Media credential | 200 × 2, 409 | 3 |

Each of the 18 cases matched the exact normalized HTTP route, status, event
suffix, parent metadata, authenticated actor/session and terminal stage
outcome. Each message store child linked to the correct service span. The
invalid input produced no storage span. Two injected insert errors rolled
back, while the real recipient saw exactly one text message and the DM
history held exactly one committed message despite replay. Actual two
Web clients entered LiveKit, close-admission revoked exactly two leases,
completed both durable SFU rows and emitted both notifications. Both stored SFU attempts reported `participant_absent` and `success`
on attempt 1 with unset error status and zero durable retries.
There were zero remaining SFU claims and errors. The close-admission outbox
rows had no causal reference. Their independent worker spans establish the
actual batch and attempt outcomes without a command-to-attempt link.
An injected finalization database failure yielded an observed worker error
and rollback. After removing the fixture fault the channel archived exactly
once and the other channel remained active. Three worker families included
observed idle batches. Tempo stored five batches for each of the three
worker families, including one failed finalization batch.

## Grafana acceptance

Panels 90/91/92 extend the existing technical row. Nine previously unresolved
signals gain declared consumers. Eight changed producer identities have fresh
versioned observations. The catalog remains exactly 318 source signals.
All/15m, 6h and 24h return precisely 10 traces /
18 message spans, 6 traces /
8 voice spans, and 15 global worker
batches, respectively. Web or the exact client version selects
16 message and 8 voice spans.
The run checked 90 concrete query scopes including each actor/session,
multiselect, bound visit/flow/operation/media when applicable, outcomes and
producer/API version. Every mismatched and wrong scope yielded exactly zero.
Actual Grafana displayed the expected operation/worker labels, values,
links and full API SHA. Screenshots were inspected at source resolution.
The table placeholder was shortened to `unknown` and the SFU confirmed
column label to `Подтверждено` after observing clipped text. A separate
owned Tempo/Grafana rendering fixture replayed the sanitized outcome shapes
using synthetic trace IDs against the final dashboard. The source diff contains only those display settings. Every query and all
executable product source are identical. The adjusted screenshots confirmed the full text.

22 affected Go packages, 77 dashboard tests, 60 catalog tests and Native
Contracts (2467 main tests plus native companion checks) passed on the actual
product source tree. Dashboard tests were rerun after the display-only diff.
The final isolated stack took 138.937 seconds and left zero
owned containers, networks, volumes or images. Earlier failed receipts are
retained in the packet, including the reproduced worker defect and unsupported
fresh structural query. No password, credential, message body, resource URL
or injected dependency error text was retained in the sanitized receipt.

## Local verification artifacts

Ignored packet `.out/issue835-server-stage-outcomes/`.

- `runtime.json` SHA-256 `f19ce0ef2953972c2c966069ad92d3d73f74a7c88b1e44244ea1cd4d2e1ea5ed`.
- `browser.mjs` SHA-256 `a8766e42d8a632411b7204bfe5ba5910bd7f3077ec9d112e96509e01747bf49f`.
- `run.py` SHA-256 `c39247d4b41d3e009f92fc34f8672431c9c8cc6aa1a0a25cd04771e97b935d75`.
- `grafana.mjs` SHA-256 `c1514daea8ff0b6be26c63b1949ffd7febfe8ade2b5bbc64143ea4b1d51cfbed`.
- `release-postgres.sql` SHA-256 `81159f5c46e94ea4c53d7f98e41681627531edd94abd09716aaf2f16fc6f8fb9`.
- `release-postgres.log` SHA-256 `080f80be1041172182e1673381866916804c87b3f0f2f9197c52a1dd309dcd17`.
- `parser-production-compact.json` SHA-256 `2530292df3cd668deaff69ca29704647e50ab9ddfe1e234cff2dfcd32239803d`.
- `grafana-panel90-bottom.png` SHA-256 `8d48fe73a3281c538594516a347862b06121cde8de8bfadfd2f5f9a403175f43`.
- `grafana-panel90.png` SHA-256 `1dec6d4d5039ca36e8f10ee72a9d9d054535a7915232763f568a154e9fada26e`.
- `grafana-panel91.png` SHA-256 `89c15f3c158b25ca2822c926e25b87a44cb55bf9be5314fa115f9740bba35459`.
- `grafana-panel92-bottom.png` SHA-256 `f68bb909700214d47f3ecaca7772224001da558314d5c52b63d0c231489d048f`.
- `grafana-panel92.png` SHA-256 `466410b68b8e3a88afbabf6731019c421e1cef4482f0ce5b2efa0329ca305237`.
- `display-only/display-check.json` SHA-256 `458c10469c15b432bceba325a8699bfbe951bf382ee61dd4a651bd24103a66bb`.
- `display-only/grafana-panel90-bottom.png` SHA-256 `0ee45d1825735c5d30bc35312df3c072ef24ede11e54b0e1ffd9039e35281c39`.
- `display-only/grafana-panel90.png` SHA-256 `1e634525cb5578fd98c5726748c29b1cb49da3417d1a63c00e53dd4912df5312`.
- `display-only/grafana-panel91.png` SHA-256 `e7eb2ad55b4f3b96d5f5bf20a2532bf54965c54c17c00647c02e728016d415f7`.
- `display-only/grafana-panel92-bottom.png` SHA-256 `b929c431494c3bd19747246d687bcb289b3b24c38d5dcf866953ec74e6ee0254`.
- `display-only/grafana-panel92.png` SHA-256 `0ebc8cb99ee1f520f57ca3ad777453f4940ead5848992e4d36c81e76cac131b0`.

Production, installed native, physical listening and release acceptance remain open. Issue #835 remains open.
