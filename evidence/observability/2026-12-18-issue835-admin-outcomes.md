# Issue #835 administrative operation outcomes — 2026-12-18

**PASS — isolated authenticated product state, stored traces and operator panels.**

Base commit `8c49522d5c0fe6d066b12337b0fb128710643aaf`; candidate source and
dashboard tree `1cccdb5f0900583c909f00e6257f83b4db7de618` before this record.
Runtime source identity matched before and after the disposable stack. The
repository-pinned Go API, PostgreSQL, TLS gateway, Collector, Tempo, Grafana
and LiveKit served three separate authenticated Web 1.0.56 browsers.

## Product and stored outcome evidence

31 exact authenticated HTTP traces covered all 14 administrative event families
from the existing `trace_http/application_events.go` mapping.

| Event family | HTTP results | Count |
| --- | --- | ---: |
| `app.category.created` | 403, 201 × 3 | 4 |
| `app.category.reordered` | 200 | 1 |
| `app.category.renamed` | 200, stale 409 | 2 |
| `app.category.deleted` | nonempty 409, empty 200 | 2 |
| `app.channel.created` | 201 × 3 | 3 |
| `app.channel.reordered` | 200 | 1 |
| `app.channel.renamed` | 200 | 1 |
| `app.channel.moved` | 200 | 1 |
| `app.channel.archived` | 200 | 1 |
| `app.admin.account.updated` | 403, 200 × 4, 409 × 2, injected 500 | 8 |
| `app.admin.password_reset_link.created` | 403, 201 | 2 |
| `app.admin.voice.kicked` | 403, 200 | 2 |
| `app.admin.voice.timeout.applied` | 403, 202 | 2 |
| `app.admin.voice.timeout.removed` | 200 | 1 |

Actual topology reads verified reorder, rename, move, revision conflict,
nonempty-category protection and empty-category deletion. PostgreSQL verified
archival. The member browser loaded the changed channel after the mutations.
Blocking a logged-in member revoked that session; unblocking left it revoked.
Promotion and demotion were confirmed by account readback. The last active
administrator was protected. A temporary PostgreSQL UPDATE trigger caused the
expected account update 500, and the previous role remained intact. The
administrator received a scoped reset link with a future expiry.

Both administrator and member Web clients established LiveKit peer connections
using the no-microphone join option. A real administrator UI kick revoked one
lease, disconnected the member peer and preserved the administrator peer.
The temporary voice timeout rejected the member's new lease request with
`VOICE_TIMEOUT` (409); clearing it allowed the member to reconnect.

Each explicit trace matched the event suffix, normalized route, HTTP status,
parent, authenticated actor/session and exact API version. Only the injected
500 was an HTTP span error. Two requests omitted optional client metadata
and remained unknown. Privacy readback found no test resource/target identifiers,
names or reset token/link. The synthetic identities were scoped to the fixture.

Eight child spans had server-confirmed provenance and the correct HTTP parent.
Seven `admin.account.update.server` spans recorded four successes, conflict,
permission denial and dependency failure. The other span recorded successful
`voice.revoke.server` with commit and enqueue marks. Successful account
updates carried the commit mark. The single linked stored
`voice.sfu_revocation.attempt` used the durable kick cause and its outbox row
completed and emitted the notification on the first attempt.

## Grafana acceptance

Panels 86 and 87 were appended to the existing technical row. Earlier panels
and datasource were preserved. All 14 HTTP event rows plus the normalized HTTP
row gained a consumer edge in panel 86. Both server stage rows gained a consumer
edge in panel 87. Producers and delivery declarations were preserved.

Actual Tempo queries returned 31 HTTP traces and eight child traces in all
three windows (15m, 6h and 24h). Independent actor and session filters returned
26/5/0 HTTP and 8/0/0 stage traces for administrator/member/target. Multiselect
returned 31 and eight. Web or the precise client version matched 29 HTTP spans.
Child spans omit client identity, so concrete client/platform filters returned
zero there. API version and producer matched every panel result. Wrong actor,
session, platform, client version, API version, producer and combined
mismatched actor/session returned zero. The Grafana renderer showed all 14
HTTP operation labels, all six statuses, both stage labels, all three outcomes,
four reasons, authorize stage, trace links and full API SHA. Top and bottom
images were inspected at source resolution. Stage attribution follows the
parent trace when client details are required.

The initial fixture failed at concurrent login and a second attempt failed
after a successful legacy empty-category DELETE because the fixture expected
the wrong JSON response casing. Sequential login and the source-defined legacy
response assertion yielded PASS. Both failed receipts are retained; neither
changed product source. The final stack took 104.313 seconds, with zero owned
containers, networks, volumes or images remaining. All 15 focused Go packages,
73 dashboard tests and 26 catalog tests passed.

## Local verification artifacts

The ignored packet is `.out/issue835-admin-outcomes/`.

- `runtime.json` SHA-256 `696bb60b443a747be25a5993c7fb8abf8fabfd889ba6504283095ca98862c18d`.
- `browser.mjs` SHA-256 `4c09686fd74959533b37f1e7d9a8cdd031d2308e7d6d268672e368cc96f67a26`.
- `run.py` SHA-256 `5573b8327cd9984f215bae8159368e7b8ae4da17f6ab98f073cca4e544204431`.
- `grafana.mjs` SHA-256 `e30fb4ead9b80b95518140501319820d47592b952d8c0edb613d522b6d7b4570`.
- Panels 86 top/bottom SHA-256 `eeb8608a8a0a7b4c12b83897995acee06fadb4bbf5cfeafa1a7220038e1cdb21` /
  `676170c07d782226535b51097faac7e85c9bc91103938c8f84ed01cc1ea3551d`.
- Panel 87 top/bottom SHA-256 `145e2b639bed312836067d93866eb454a9a2f0ac80b39631e4cc37727fde4654`.

Physical media, installed native clients, deployed dashboard readback and
production release are **NOT_RUN** for this packet. Issue #835 remains open.
