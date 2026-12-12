# Web session check after a dropped realtime connection

Issue #835 and the session-recovery portion of #899. Source baseline
`032d68a123d55f6a2fa65da3a2a945cb4730240f`. On an isolated stack, two real Chromium
contexts use the Go API, PostgreSQL, WebSocket, Collector, Tempo and Grafana.

The receiver goes offline and loses its realtime socket. The sender
commits a new message while the receiver is offline. After reconnecting
without a document reload, the receiver renders the missed message once
and receives the next live message. PostgreSQL matches the three messages.

The browser submits a bounded `realtime.session_check` terminal with
`stage=authorize`, `outcome=failed` and `reason=session_check_inconclusive`.
Grafana readback matches its exact exported span and confirms its start
and authorize checkpoint. The failed check and the restored connection
share the authenticated receiver session and visit. The restored server
upgrade returns HTTP 101 and reaches ready. Private message contents and
IDs are absent from the verified session-check graph.

22 focused Web tests passed. To rerun, set `QA_SESSION_CHECK_WITNESS=1`
and run `python -u -m tools.qa.tracing_flow.realtime_recovery` using the
[owned runtime setup](../../tools/qa/tracing_flow/README.md).
Deployed Grafana and packaged-client acceptance remain open.
