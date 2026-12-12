# Web AFK arrival after SFU cleanup

Issue #835 and AFK-001. Baseline `859902992461aa650b306ad7cf43acd5dea131ea`.
The fixture uses two local Chromium contexts and an owned stack with PostgreSQL,
API, LiveKit, Collector, Tempo and Grafana. Both users start as listeners in
the same room. The administrator stays active and the other user exceeds the
actual 60-second inactivity setting.

- **Baseline.** PostgreSQL recorded AFK_MOVE and completed SFU cleanup before
  notification. The browser received the correct destination event and sent
  no request for a destination lease. The focused late-revocation test failed.
- **Candidate.** Two isolated runs reached the AFK room on a new connected peer.
  PostgreSQL showed one active destination lease for the member, the revoked
  source lease and completed outbox work. The administrator stayed in the
  source room. Grafana returned the successful voice.join terminal and the
  HTTP 201 API span parented to the exact browser destination request.
- **Visual review.** The source dock showed two participants and the normal
  muted microphone control. The AFK dock showed one participant and the
  disabled microphone control. The test asserted that control was disabled.
- **Regression tests.** 39 focused Web tests and all 2,297 Web unit tests passed.
  The tests cover the late matching lease, stale lease rejection, explicit
  leave and a newer connection winning during revocation.

Run `python -m tools.qa.tracing_flow.afk_arrival.flow` using the
[isolated runtime setup](../../tools/qa/tracing_flow/README.md).
The existing server counter measures the committed revocation. This test
confirms the subsequent local browser arrival through its existing join trace.
Deployed and packaged-client acceptance remain open.
