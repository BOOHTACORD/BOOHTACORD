# Issue #835 — private conversation HTTP outcome history

Base `bba319438ea9194dbc3bece8698d42cf871897f9`.
Tested tree `7e76b63cb7c8c515fb83b6878fcd664863256bee`.

## Source and consumer

All nine mapped `app.dm.*` event families already existed on normalized
server HTTP spans. The base catalog had zero declared event consumers for
these families. The general HTTP history did not select those events
independently. The regression failed because panel 83 was absent.

Panel 83 is appended to the existing collapsed technical row in
`boohtacord-traces`. Its query selects the exact nine event names and
their rejected/failed variants with authenticated user/session, producer,
API version and known platform filters. It displays the normalized route,
HTTP status and existing trace drilldown. No DM ID, recipient, message
ID, attachment name or content is selected. The operation may be an
idempotent acceptance; the HTTP result alone does not establish receiver
rendering. The catalog has 318 records; only consumer references/decisions
for the nine DM rows and normalized HTTP request row changed.

## Isolated real-stack runtime

Three separate authenticated Chromium contexts used the real Web build,
Go API, PostgreSQL, Collector 0.161.0, Tempo 2.10.3 and provisioned
Grafana 13.3.0. Two member accounts shared a private conversation. An
administrator outside the pair attempted search and send. The happy-path
send was made from the normal Web composer; remaining HTTP operations
used browser-authenticated requests with independently assigned trace
parents. The receiver displayed the sent and edited text, preserved it
after a failed edit and removed it after deletion.

| Bounded server event | Observed HTTP |
|---|---:|
| app.dm.created | 201 |
| app.dm.attachment.uploaded | 201 |
| app.dm.message.sent | 201 |
| app.dm.message.edited | 200 |
| app.dm.message.edited.rejected | 409 |
| app.dm.message.edited.failed | 500 |
| app.dm.message.reaction.added | 204 |
| app.dm.message.reaction.removed | 204 |
| app.dm.search.completed | 200 |
| app.dm.read_cursor.advanced | 200 |
| app.dm.search.completed.rejected | 404 |
| app.dm.message.sent.rejected | 404 |
| app.dm.message.deleted | 204 |

The conflict used a stale revision. A disposable database trigger caused
the edit failure; it was removed after the 500. The previous revision
and receiver text remained correct, and deletion was confirmed in the
database. Real reaction state, search results and the monotonic cursor
were checked. The outside administrator received 404 for both attempted
operations without the private message value.

Each of the thirteen exact stored traces contained one matched server
HTTP span, the expected empty-attribute DM event, expected status and
parent identity, the corresponding authenticated actor/session, and
source-bound API version. Only the injected 500 was a server error
among the thirteen. Trace documents were checked for absence of the
synthetic message, search and file markers and message, attachment and
conversation identifiers. The negative control platform field was
absent on these HTTP spans; no claim of known client platform is made.
The actual browser receiver and stored server trace are separate
observations.

## Grafana rendering and filter controls

The actual provisioned panel query matched all thirteen selected trace
identities in each of the 15m, 6h and 24h windows. Three exact actor/session
filters matched seven, four and two; the two-member multiselect matched
eleven. Wrong actor, crossed session, wrong API version, other producer
and selected Windows platform matched zero. Correct API version and
producer matched thirteen. Selecting Web also matched zero because the
server spans had no platform value; this is unknown platform, not a
claim that the underlying browser operations did not occur.

The first actual rendered panel passed the query and status checks but
its source-resolution screenshot showed clipped normalized routes.
The route column was widened and the HTTP column bounded. The final
render showed complete routes, HTTP status and trace links at the
front, with actor/session/version accessible by horizontal scroll.
The selected sender view showed 201/200/204/409/500 and eight visible
links (including ordinary cursor traffic); the exact selected-trace
sets were independently checked through the query API.

Final run 75.672 seconds, stable source and zero owned containers,
networks, volumes or images remaining. Forty-three focused dashboard
and catalog tests passed, including the new consumer/scope regression
and the column width check.

Sanitized local runtime receipt SHA-256:
`e280a84865404b8880cca70e16fc682692878621a8a9ac5e71dbe93c3a761430`.
First runtime receipt:
`f7a4ae1636d6a1be1b5823d8951bd69969633c03e2738db1686d867e595a3e51`.
Final screenshot:
`56fb303a31fc0ba878a32278de2d7e3574f34257c53dc54c29d2fe711febb95d`.
No raw trace or session identities, screenshot or payloads are published.
The product runtime source and telemetry producers were unchanged.

Production Grafana publication/readback and installed-native delivery
remain NOT_RUN. The local browser fixture does not establish a physical
client/device or complete per-operation failure matrix.
