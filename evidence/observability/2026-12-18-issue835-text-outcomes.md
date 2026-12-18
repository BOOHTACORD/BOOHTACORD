# Issue #835 text-channel and archive HTTP outcomes — 2026-12-18

**PASS — isolated authenticated product state, stored traces and operator panel.**

Base commit `eff6c46be5680dab049f54bd51308d5a9caad0e7`; candidate source and
dashboard tree `e65e4c0490dc60de52c3d1e82fcb4f765b8e1fc2` before this record.
The runtime source identity matched before and after the fixture. The existing
Go API, real PostgreSQL 17.6, TLS gateway and Web 1.0.56 were built and exercised
on a disposable owned stack with separate authenticated sender, receiver and
administrator browsers. Collector 0.161.0, Tempo 2.10.3, Grafana 13.3.0 and
LiveKit 1.13.7 were the repository-pinned components; the media plane was idle.

## Stored and product evidence

21 exact action traces covered all 14 HTTP event families in the existing
`trace_http/application_events.go` mapping. Six additional UI-generated
read-cursor events were checked as owned, making 27 observed panel results.

| Event family | HTTP results for explicit actions | Explicit count |
| --- | --- | ---: |
| `app.message.sent` | 201 (UI send and linked attachment) | 2 |
| `app.attachment.uploaded` | 201 | 1 |
| `app.message.edited` | 200, stale 409, injected 500 | 3 |
| `app.message.reaction.added` / `.removed` | 204 / 204 | 2 |
| `app.message.pinned` / `.unpinned` | 403, 204 / 204 | 3 |
| `app.channel.read_cursor.advanced` | 200, deleted message 404 | 2 |
| `app.message.search.completed` / `app.channel.search.completed` | 200 / 200 | 2 |
| `app.message.deleted` | 204 | 1 |
| `app.channel.readonly_archive.created` | member 403, admin 200 | 2 |
| `app.archive.search.completed` | 200 | 1 |
| `app.channel.readonly_archive.restored` | conflict 409, admin 200 | 2 |

The receiver UI observed send, edit and delete. The stale edit and the isolated
PostgreSQL edit-failure trigger preserved the existing revision and receiver
content. The trigger was removed in the fixture cleanup path. Actual API state
confirmed reaction add/remove, admin pin/unpin and member denial, monotonic
read cursor, searchable current message, attachment linkage, archive search and
restored content. The deleted cursor 404 included the separate unavailable
reason event. Each explicit trace had the exact expected mapped event (success,
rejected or failed), HTTP status, template, parent and authenticated actor and
session. Only the 500 span was error in this explicit set. Privacy readback
found no raw channel/category/message/attachment IDs, content, query marker,
file name or fixture authentication material. Two requests omitted optional
client metadata and remained unknown. The source/API version was exact.

## Grafana acceptance

The existing `boohtacord-traces` dashboard retained its UID, previous panels,
queries and datasource. Its technical row now contains panel 85. The bounded
anchored event selector matches the 14 enumerated families and their rejected
and failed forms. The catalog recognizes that finite selector without matching
unrelated event names or unrestricted wildcard predicates. All 14 source rows
now have a declared consumer; normalized HTTP gains the same consumer edge.
No producer or delivery declaration changed.

Actual Tempo queries returned all 21 explicit results plus six owned cursor
results for 15m/6h/24h. Independent actor and session filters matched 7/9/5
explicit cases; the two-member multiselect matched 16; Web and client version
matched 19 known explicit cases and API version/producer matched 21. Wrong user,
session, platform, client version, API version, producer and mismatched
user/session each returned zero including background events. The renderer
showed all 14 mapped operations across the scroll range, 200/201/204/403/404/409/500,
trace links, unknown client fields and the full API source SHA. Top and bottom
screenshots were inspected at source resolution. Other identities follow the
operational columns; the table uses sampled spans and the HTTP result describes
acceptance, including possible idempotent ACKs.

The first runtime passed; visual review found the API SHA pressed against the
column boundary. The final wider column and stable-header renderer check passed
on the exact candidate, including actual text-fit observation. Both receipts
are retained. The final isolated stack took 76.328 seconds and left zero owned
containers, networks, volumes or images. Eleven focused Go API/trace packages,
71 dashboard tests and 26 catalog tests passed, including finite-selector and
exact event-family regressions.

## Local verification artifacts

The ignored packet is `.out/issue835-text-outcomes/`.

- `runtime.json` SHA-256 `916e5e7e5fce8636e81e3d67f04c78e29afd5597a2bc47e332827033eb33f669`.
- `browser.mjs` SHA-256 `28d1cb6cd769452a9c796d9ff41b1d4f0515e0b9934fcfb2eee38011b86aa803`.
- `run.py` SHA-256 `2f39b5a4b91843a27f644e66bc344214a89f89a5f894e8010e1f04c0e866da82`.
- `grafana.mjs` SHA-256 `21b9a936b4409cc1dea2d3b3bceab7382c38e1afac1b08e8a9645439a1c12052`.
- Screenshots SHA-256 `cda676dca0bcad80b19dbcf4e92d27bfb0ba546b0acf947c6bf0a896f16d5e02`
  and `29ea20d3fc2961547b4944eb201bcf4254fc81efb115a3286feed713733f3117` (test identities).

Physical media, installed native clients, deployed dashboard readback and
production release are **NOT_RUN** for this packet. Issue #835 remains open.
