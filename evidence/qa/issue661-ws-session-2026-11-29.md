# Issue661 WS/session acceptance — 2026-11-29

## Scope and baseline

Base master: f22911e589a72d855a180e2f7e6a069deb7e3bef.
Route: realtime/connect_session -> chat_routes/realtime_routes ->
identity/authenticate_session/api.Require. Existing500deployment/5account/
2session defaults, Origin/auth/flow context, healthy stream lifetime and
active session monitor are preserved. T010/RT689-028/029/030 edges were read;
requirements/backlog are unchanged. No production/server deployment.

The initial unbounded-lookup hypothesis was disproved: Authenticate already
owns5s. Real private sessions-table lock returned generic500 after5.005s.
The narrow fix maps a non-credential Require failure on /api/v1/realtime
only to503 REALTIME_UNAVAILABLE, Retry-After1/no-store/no cookie/no upgrade.
Invalid credentials remain401; other paths/Optional retain their behavior.
Typed deadline/cancel/database-error regressions failed RED before this fix.
OpenAPI documents the retryable pre-upgrade contract; frames are unchanged.

## Actual isolated observations

Command: python -m tools.qa.ws_session.run --output .out/ws-session-final
Pinned Go1.26.4/Python3.12.15/Node24.18, PostgreSQL17.6, original production
Caddyfile/TLS/API, pinned standalone LiveKit1.13.7 and real Chromium peer.
No Redis, egress, fake sessions service, clocks or mocked transport.
560own private session rows/140synthetic identities; cookie/token bytes stay
in process memory/stdin, never reports, labels or committed artifacts.

Initial complete checkpoint:22/22 PASS in84.918s.108runtime/config/controller
source hashes matched that checkpoint; source stability and owned cleanup PASS.
Report SHA256:34f4ddca2844d383b4264d4e8bf7b32ec5ea2f58ab49bb4129a24b84fdd59248.

- 20same-session requests admit2/reject18; account race admits5/reject7,
 then independent fourth cookie rejects1. Graceful/TCP release reconnects.
- 20malformed426,10foreign403 and10invalid401 upgrades leak no slots;
 all5account slots remain usable. Stepped1/10/100 actual sockets drain.
- 490preloaded plus30fresh eligible cookies admit10/reject20;501st rejects.
 500sockets held10s, release499/reconnect500, final active0. Quota counters
 delta626accepted/47rejected. CPU delta6.49s; peak RSS101924864bytes,
 FD540, goroutines1556, DBconnections12, below fixed QA stop conditions.
- Healthy WS survives6s beyond auth lookup timeout. Real sessions lock gives
 safe503 in5.006s/no slot/no cookie; same API recovers. Paused PostgreSQL
 gives503in5.006s and active close1013within10s; same-instance recovery.
- Logout closes1008in0.168s; old cookie redial401/no cookie; sibling stays.
- Real data-only ICE-connected LiveKit participant appears over roster-v2 WS.
 Paused SFU yields HTTP503 VOICE_PRESENCE_UNAVAILABLE and explicit WS error,
 zero false-empty successes. Unpause/rejoin yields a new WS1member snapshot
 and HTTP200with1participant. Final87realtime series use finite labels.

## Regressions and CI integration

Focused native auth/session/admission:84PASS/13DB-dependent skips/0FAIL;
these skips cannot substitute the mandatory full real-DB hosted backend.
Native driver parser/privacy:2/2race PASS,0skips under pinned Linux toolchain.
Receipt mutation and profile-gate regressions:8PASS after the public-report fix. Native Contracts1915
Python tests/28existing guarded skips and all remaining native checks PASS.
Contract verifier:
29tests/schema/native138public-route parity PASS.

New ws-session actual profile has its own disposable VM/900s budget and
required22-case source-bound receipt. Existing lifecycle1500/next1200/SFU900
budgets, captures, run/attempt/owner/cleanup and release/physical gates remain.
Source-only network-routing metadata records new digests; prior evidence is
preserved. Product-map exact auth component and generated companions updated.

The first quota pilot failed on legitimate non-JSON426; only JSON responses
are now parsed. The first integrated run reached18cases then failed real
peer ICE establishment. A private diagnostic confirmed 'could not establish
pc connection': forcing SFU node IP127.0.0.1 across Docker was unstable.
The fixture now advertises its isolated Docker interface; the standalone
roster checkpoint and full unchanged22-case assertions then PASS. No retry,
removed assertion, extended budget, production media or network-policy fix.
Initial native Contracts exposed stale source-only routing hashes; a new
source-only companion records the intentional map change, old records kept.

## Hosted publication and final-source gate

The first CI run2328 executed all3WS operations successfully, then the strict
artifact privacy collector rejected numeric policy.session=2 as a sensitive
field. The signed/digested failure receipt was inspected (owned cleanup PASS).
Renamed this quota metadata to per_session without relaxing safe_json.
A new direct collector regression first reproduced the real privacy failure,
then published the complete22-case fixture and still rejected a secret cookie.
The later local real-roster checkpoint passed with explicit127.0.0.1 signaling
and the Docker SFU interface. This removes localhost/IPv6 ambiguity; the exact
cause of one intermediate signal-connection failure was not established.
One subsequent local repeat stopped on a4812bind collision with another QA
checkout; its resources were left untouched. The owned failed-start container
was independently removed with the original label/namespace guard. This FAIL
is not an accepted runtime report. Final-source full acceptance is required
in the isolated CI VM, separate from concurrent local checkouts. The earlier
108hash checkpoint must not be presented as the later final harness revision.

The next CI2329 accepted22WS observations/108source hashes, source stability
and cleanup (206.294/900s), full backend2144/0skips and Contracts1916tests.
Its aggregate then exposed a second explicit three-profile archive-name list
missing ws-session. New multi-archive RED/GREEN regressions cover every
registered profile, real downloaded-layout verification and original attempts;
foreign source/run, unknown profile, future attempts, missing peers, tamper and
failed runtime stay rejected. Added only the new explicit enum, no broad slug.
The first faults load attempt had one fanout error/653observations; p95=6.19ms,
recovery PASS. Cause is not established; preserve failure and retry unchanged.
Final-source full green CI and independently checked artifact remain required.

## Limits and merge gate

This is synthetic backend security acceptance, not physical Web/Windows/
Android UI acceptance, voice quality, UDP/TURN/NAT or production capacity/SLO.
The SFU peer sends only a fixed one-byte data payload, no microphone/camera.
Uploads/access and the wider outage/fault matrix remain open in661.
Fresh full CI must pass and its WS artifact/source/cleanup be independently
verified before expected-head merge; remote master must match accepted tree.
Hosted evidence and final merge identity are linked from the issue/PR.
