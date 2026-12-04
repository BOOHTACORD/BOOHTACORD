# Dependency outage acceptance (#661)

Run `python -m tools.qa.dependency_outage.run` on Linux with pinned project toolchains and local Docker. It owns only labelled PostgreSQL17.6, Redis7.4.12, LiveKit1.13.7, Caddy2.10 and the current API on fixed loopback4810/4820/4880/4881/4882. Occupied ports fail before admission. Redis belongs to the existing SFU topology; this adds no default API dependency.

The finite20-case matrix covers three actual DB pauses and authenticated503/WS1013 recovery, concurrent session lookups, killed DB connections, text/DM locks after authentication, no late commit and same-ID replay, active ICE/data roster through Redis/SFU pauses, cold process recovery of both services, API restart with preserved session/message, all metric labels and three original40second fault-load profiles. Process restarts explicitly disconnect/rejoin the synthetic media peer; no seamless RTP or physical-device claim is made.

Message persistence now has its own5second context, while existing authentication lookup is separately bounded. Retryable failures have explicit503, no-store, Retry-After1 and no new cookie. Healthy WebSocket lifetime and15minute upload streaming retain their own budgets. The load driver observes a committed201 message against the parent profile lifetime, retaining the original5second delivery timeout and every failure/SLO assertion.

The final report includes runtime/config/harness hashes, API binary hash, full original load reports, privacy/resource observations and ownership cleanup. No source changes may occur while it runs. CI requires this report alongside the existing WS report, under the unchanged900second profile budget. Existing UI screenshot and source/run/original-attempt checks remain mandatory.

Initial, post-pause and process-restart signal admission share the existing
four-attempt/25-second bound. Only a confirmed WebSocket handshake500/502/503/504
from the signal-connect stage qualifies for a one-second delayed retry. Each
attempt obtains credentials outside that handler. Authorization/rate-limit
denial, cancellation, publication errors and unknown failures stop immediately.
Connect/pause rows retain attempt count and finite recovery time; real connection,
reliable data publication and original presence assertions remain mandatory.
An HTTP200 validation probe does not establish RTC node admission readiness.

Focused checks:

```sh
python -m unittest tools.qa.dependency_outage.test_receipt tools.qa.dependency_outage.test_privacy tools.ci.actual_acceptance.ws_profile.test_profile
cd backend
go test -race ./internal/chat/create_text_message/... ./internal/chat/send_direct_message/... ./internal/identity/authenticate_session/... ./internal/load/run_profile ./internal/load/exercise_actor ./internal/load/connect_realtime
```

A historical single fanout failure cannot be retrospectively assigned a cause from its aggregate artifact. A deterministic phase-expiry-after201 regression reproduces that failure class; the missing-delivery control still fails. Every actual repeated load profile must independently pass unchanged delivery thresholds.
