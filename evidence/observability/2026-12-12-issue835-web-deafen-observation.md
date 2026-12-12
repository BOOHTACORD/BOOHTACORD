# Web deafen acknowledgement and participant state

Issue #835 and the Web deafen portion of #786. Source baseline
`859902992461aa650b306ad7cf43acd5dea131ea`. The isolated stack uses two Chromium contexts,
PostgreSQL, the Go API, LiveKit, Collector, Tempo and Grafana.

The administrator and observer join one voice room as listeners. The
administrator toggles remote audio off and back on. The observer sees the
participant card move from microphone muted to headphones muted and back.
The local card follows the same sequence and the microphone control is disabled
during deafen. Both original peers remain connected. The two captured cards
show a single red status icon whose shape changes with the operation.

Each update returned HTTP 204 on the same lease. The fixture binds the
browser request to the exact API parent in Tempo and verifies one
`app.voice.deafen.updated` event without a body. The API span retains its
route template, HTTP status and authenticated session. The standalone
legacy browser span retains the causal anchor while the relay strips browser
HTTP attributes. The browser response records status separately.

The four focused Web suites and the native Go deafen packages passed.
Run `python -u -m tools.qa.tracing_flow.deafen_observation.flow` using the
[owned runtime setup](../../tools/qa/tracing_flow/README.md).
Deployed Grafana, physical listening, screen-share audio independence
and packaged-client acceptance remain open.
