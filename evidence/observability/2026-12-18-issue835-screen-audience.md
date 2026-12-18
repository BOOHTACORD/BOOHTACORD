# Issue #835 screen audience transitions — 2026-12-18

**PASS — isolated server state, trace storage and operator panel.**

Base commit `3298f8f89f2e0f187cd54fc8425769b59465c0c6`, tested candidate source
and dashboard tree `bb5eab7f9921ac59130bfc8f271cc9f798c82b6b` before this record.
The runtime tree matched before and after the fixture. The existing screen
presence service and API routes, authorization middleware, tracing middleware,
request export policy and timed memory store were exercised through an actual
local HTTP server. Principals, authority and publication state were synthetic;
no PostgreSQL lease or LiveKit publication is attested by this fixture.

## Stored evidence

The actual API provider used its normal batch processor, presence export
filter and OTLP export to repository Collector 0.161.0, Tempo 2.10.3 and
Grafana 13.3.0, with isolated Prometheus 3.11.2. Exact image digests are recorded
in the local runtime receipt. Only the fixture used an always-on sampler.

19 requests completed with expected HTTP statuses. Tempo contained 14 exact
traces and omitted five routine successful heartbeat/poll requests. Eight
stored traces had the intended audience-transition events:

| Source operation | HTTP | Stored events |
| --- | ---: | ---: |
| `app.screen.viewer.started` (watch) | 204 | 4 |
| `app.screen.viewer.stopped` (unwatch) | 204 | 1 |
| `app.screen.audience.cleared` (explicit owner clear) | 204 | 1 |
| `app.screen.audience.cleared` (owner/viewer discover absent publication) | 200 | 2 |

Repeated stop/clear requests, stale track or denied actor (404), missing
session (401) and unavailable publication (503) had stored HTTP traces without
an audience transition. Every stored span had the expected source version,
normalized route, HTTP status, parent, authenticated actor/session where known,
and optional session-bound platform/version. No raw lease IDs, track SIDs,
synthetic cookie values, channel, URL query or event attributes leaked into
these traces. The 503 span had error status; expected 4xx did not.

## Grafana and query acceptance

The existing `boohtacord-traces` dashboard retained its UID, previous panels,
queries and datasource. Its technical row now contains panel 84, which uses
exact audience event names and maps the five current normalized routes to
operator-readable transitions. Expiry via TTL and background cleanup may occur
outside these HTTP spans. These observations concern server audience state;
actual rendered frames, media and physical viewing have separate gates.

The provisioned query returned eight transitions for each 15m/6h/24h window.
Independent user/session/platform/client-version filters returned Web six and
Windows two; API service and source-version filters returned eight. User/session
multiselect returned eight. Wrong user, session, platform, client version, API
version, producer and a mismatched user/session each returned zero. Grafana
render showed all five transition labels, both 200 and 204, both platforms,
client versions 1.0.56/1.0.61, full API source version and eight trace links.
The screenshot was inspected at source resolution. Long identity columns are
after the operator transition, HTTP and version columns.

Four catalog producer rows (including the two different clear sites) now have
a declared consumer in panel 84. The normalized HTTP signal gains that panel
edge too. No producer or delivery declaration changed.

## Reproduction and limits

The first candidate stored the expected traces and returned eight for all three
windows but failed a specific client-version filter with Tempo 400. The compact
exact-event predicate fixed that failure. A subsequent render had the API
version at the far-right edge; the final table order/width was corrected and the
full runtime/query/render rerun passed. Both earlier receipts are preserved.

Five focused Go packages passed (presence service, memory, API, start tracing,
HTTP tracing). Dashboard regression and catalog checks passed. The local ignored
packet is `.out/issue835-screen-audience/`:

- `runtime.json` SHA-256 `151afd98acb49619f8e114bcdcf97b61964a1a3d83b3eca092529fbfa93e2efb`.
- `fixture_test.go` SHA-256 `970d3386a08a995dcc9ab4f9158381dec574d7b3ebcff63f0e0cfd5afd0f9896`.
- `grafana-panel84.png` SHA-256 `1870f81cfcd6a1d26174211edcfd7c1f42a024db25328c08bd00304f411cd574` (synthetic identities only).

The fixture's owned resources were removed, with zero containers/networks
remaining. Installed clients, physical media, deployed Grafana readback and
production release are **NOT_RUN** for this packet. Issue #835 remains open.
