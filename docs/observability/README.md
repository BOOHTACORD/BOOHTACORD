# BOOHTACORD observability

The API records one server span per named HTTP route, one span per realtime
connection, and one span per voice background attempt. Web and Flutter clients
record explicit API, voice, realtime and screen operations. Span names are fixed.
HTTP clients send W3C `traceparent` to the API; the server continues that trace
and preserves its parent span ID. Flutter sends the header during WebSocket
handshakes. Browser WebSocket cannot set a custom HTTP header, so it sends the
W3C `traceparent` and optional `tracestate` as bounded handshake query parameters, which the API
extracts only on the realtime upgrade. Web voice operations explicitly restore
their span context around API calls made after `await`.
The client relay strips request supplied attributes and links before export,
except for the bounded `audio.input.switch` outcome. That span keeps only
`platform=web|android|ios|windows|macos` (derived from the validated relay
platform), `phase=prejoin|active|reconnect`, and
`result=success|fallback|error`. Device IDs, device labels and audio are never
included in this outcome.
It keeps at most four fixed `app.client.<operation>.started/completed/failed`
events per allowlisted span, without event attributes. This limits accidental
leakage of message content, IDs and tokens into Tempo.

## Production wiring

The infrastructure runs in `/opt/boohtacord-observability` on
`167.233.56.32`. Its HTTPS ingress is `https://metric.bootybay.ru/v1/traces`
and `/v1/metrics`. The collector, Tempo and Prometheus listen only on the
server's loopback or Docker network. Tempo retains traces for seven days;
Prometheus retains metrics for seven days or 2 GB, whichever is reached first.

Set these in the **API host's** private `.env` before publishing the changed
API image:

```dotenv
OTEL_EXPORTER_OTLP_ENDPOINT=https://metric.bootybay.ru
OTEL_INGEST_AUTH=Basic <base64-of-otel-colon-ingest-password>
```

The ingest password is held on the observability server in
`/root/.config/boohtacord-observability/ingest-password` (root only). Use it to
form the HTTP Basic header. Never add that password or the Basic header to a
client binary, repository, Grafana panel, log or trace. The browser and Flutter
clients send same-origin authenticated OTLP batches to
`POST /api/v1/telemetry/traces`; the API supplies the server-side collector
credential. The route requires a session, Origin check and rate limit.

The production API and web client run at `v.bootybay.ru` on `176.108.242.211`.
The API joins a dedicated `telemetry-egress` Docker network for outbound OTLP;
PostgreSQL and other management interfaces remain on the internal network.
The API container maps `metric.bootybay.ru` to `167.233.56.32` while retaining
the domain for HTTPS certificate validation.

## Dashboards and incident use

Start with the [on-call integration map](../operations/oncall-integrations.md)
for dependency boundaries, exact timeout/retry behavior, administrator readiness,
safe recovery and the distinction between source proof and live acceptance.

- [Runtime](https://grafana.fa.shaneque.ru/d/boohtacord-runtime/boohtacord-7c-runtime): three target health checks, API request totals and 5xx share for the selected time range, span rate, route traffic and p95 latency, status and route tables, Tempo live traces and storage process memory.
- [Traces](https://grafana.fa.shaneque.ru/d/boohtacord-traces/boohtacord-7c-traces): HTTP requests, errors, slow requests, client actions and application event searches. Trace IDs open the full waterfall and its event timeline.

Successful state-changing API responses add a fixed `app.*` event to the
existing HTTP span; 4xx and 5xx responses use `.rejected` and `.failed`.
Web and Flutter voice, realtime and screen operations add lifecycle events.
For `realtime.reconnect`, `app.flow.reason` describes the terminal attempt;
`app.realtime.trigger`, when present, describes the bounded preceding recovery
trigger. A successful reconnect does not erase the preceding failed attempt.
On a successful reconnect, `app.realtime.recovery.duration_ms` measures from
disruption of a previously ready socket to the next `connection.ready`, across
retry attempts. It is not application-state restoration or voice recovery;
an absent value means not measured. It is a bounded trace attribute, not a
metric label or an exact population-wide latency distribution.
`realtime.session_check` is a separate post-disconnect session revalidation,
not a WebSocket attempt. `auth_revoked` indicates a definitive unauthenticated
response; timeout or a failed check is `session_check_inconclusive` and does
not establish revocation. An expired session or a telemetry outage may prevent
client export, so an absent trace is not proof of any outcome. Deploy the API
relay before clients using the new operation: older relays discard that span
as unsupported while continuing to accept compatible existing spans. An older
relay also drops the unknown duration attribute from an otherwise valid
`realtime.reconnect` span; neither case proves the corresponding event absent.
`voice.background` reports the Android foreground playback service start or
an unexpected service stop, not proof that audio was physically audible.
Web and native RNNoise use the existing sampled `voice.audio.sample` operation with bounded
`noise.engine`, `noise.status`, `noise.reason` and coarse yes/no counter flags.
`processed`, `underrun`, `overrun`, `processor_error` and native `fallback_frames`
describe cumulative local counters since processor creation, not a rate or
current audio quality. Native code emits only positive observed flags; unavailable
or zero-valued native counters remain unknown instead of being inferred as zero.
Per adapter, each active/error/fallback/fallback_failed category emits at most
once per 10s; fallback is recorded only after the browser fallback is configured,
and a failed fallback is distinct from an active browser engine. No device ID,
audio level or PCM is included. Grafana panel 69 is GLOBAL; dashboard filters do
not apply, and absence is unknown. An older relay strips the new attributes,
so roll out the API before the Web client; an accepted span alone is not proof
that the new fields reached Tempo. RNNoise processing is not proof of audibility.
The Traces dashboard separates 4xx other than 429, 429, and server failures;
a 4xx is not automatically expected for every operation. These sampled trace
tables are diagnostic evidence, not exact request counts or error-rate SLOs.
For text read cursors, `boohtacord.read_cursor.unavailable` counts only the
handler's known unavailable result; `app.channel.read_cursor.unavailable` is
the corresponding sampled server-span event. Neither distinguishes a deleted
message from an unavailable channel or access, and other 404s are excluded.
The counter has no user, channel or message labels. A missing series is unknown.
Web delays another attempt for the same unavailable cursor until a later UI
event after 30 seconds; it does not mark the cursor as read on failure.
`boohtacord.voice.afk.transitions` counts a committed AFK lease revocation and
cleanup outbox as `lease_revoked`, or a failed eligible routing attempt as
`error`. It does not count ordinary idle polls or prove that the client arrived
in the destination channel; labels contain only the bounded outcome.
The API also exports `boohtacord.screen.telemetry.relay.operations` and
`boohtacord.screen.telemetry.relay.duration` with a bounded `outcome` label.
`enqueued` means the authorized-recipient event was handed to the coalescing
publisher; it does not prove delivery, rendering or audio. `no_viewers` and
`no_authorized_viewers` are distinct from stale, rate-limited and unavailable.
Malformed requests rejected before the relay service are not counted by these
instruments. A missing series is unknown, not a measured zero.
`app.voice.deafen.updated` and its `.rejected` / `.failed` variants record
the corresponding HTTP result without the requested state or lease ID in event
attributes. Acceptance alone does not establish receiver or UI state.
The event panels find spans containing these events; open a trace to inspect
the event name and time. A successful API response indicates acceptance, not
necessarily a distinct database change for an idempotent request. Realtime
broadcasts are not recorded individually because they can be frequent and
contain private identifiers.

The fixed operational paths `/metrics`, `/api/v1/health`,
`/api/v1/maintenance`, `/api/v1/auth/session`, `/api/v1/telemetry/traces`,
`/api/v1/voice/screen-metrics`, `/api/v1/voice/rosters/events` and the two
`/internal/` hooks bypass request spans, HTTP request counters and access logs.
The browser and Flutter OTLP exporters use untraced transports. Application
actions, including auth attempts and voice lease changes, remain observable.

Start with target health, then request rate, error rate and p95 duration.
Open a trace for the affected route or operation. Compare voice joins,
reconnects and screen share spans to the corresponding API route span. A missing
signal is a deployment or exporter problem; it is not evidence of a healthy
feature. Investigate collector and Tempo health and the API environment before
using empty panels to make an SLO decision.

The HTTP metrics use bounded method, route template and status labels. No
usernames, DM identifiers, message bodies, tokens or raw URL paths are
recorded. Existing application logs remain local; this deployment does not
create a log collection pipeline.

Grafana 13 serves plugin modules through its own `/public/plugins/` route.
The Grafana nginx virtual host must proxy `/public/` to `127.0.0.1:3000`;
serving `/usr/share/grafana/public` directly breaks the Tempo plugin. After
repairing a previously cached 404 response, clear the browser cache once.

## Verification

`docker compose -f /opt/boohtacord-observability/compose.yaml ps` shows the
three infrastructure services. On the server, Tempo `/ready` listens on
`127.0.0.1:3200` and Prometheus `/-/ready` on `127.0.0.1:9091`. The synthetic
OTLP smoke tool is `tools/qa/otlp_smoke/smoke_otlp.py`; it requires an
authorized HTTP Basic password file and emits metadata only. See the evidence
record for the last verified results and outstanding production checks.
