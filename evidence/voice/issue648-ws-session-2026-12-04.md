# #648: isolated signal admission failure

## Scope and preserved baseline

Base: `aa887882dc77f1f323b9053b4bf1002bb78d4563`; branch
`codex/issue648-ws-repro-20261204`. Application/SDK sources, server configuration,
image versions and client recovery policies are unchanged. Only owned disposable
fixtures were faulted. No production deployment or user sessions were touched.

The earlier hosted failure stopped after nine cases at the old combined
`media.py:42`, with AssertionError. Its preserved diagnostic archive SHA256 is
`53dee70fa4870a42eb57101bdd24a74c75fba3464e6bf823157d3b9ec4849fb8`.
It did not retain a handshake status, so its exact historical cause remains
unprovable from that artifact alone. This packet reproduces and fixes a real
failure of the same one-shot reconnect boundary, rather than relabelling a pass.

## Reproduction and causal intervention

Six fresh-fixture runs of unchanged `media.run` passed all six cases each.
Separate Redis-pause diagnostic holds were 0/0/5/10/20/0 seconds; these passing
runs are not causal proof. Rapid real Room replacement then failed after 36,
47 and 69 completed cycles, with an additional first-connect failure. The
credential was not expired in the first burst (about15 seconds into a59-second
validity). No credentials, participant IDs, SDP or exception messages are public.

Failure-only instrumentation established signal-connect, SDK ConnectionError,
reason6 (WebSocket), actual handshake HTTP500, separately successful validate200,
and the SFU category `could not find any available nodes`.

Pinned LiveKit v1.13.7 (`8d11efdfcd4220092b6ac7b8a21af28526da5a6b`):
[`selector/utils.go`](https://github.com/livekit/livekit/blob/v1.13.7/pkg/routing/selector/utils.go)
requires a SERVING node with registry statistics younger than five seconds.
Docker unpause/HTTP readiness does not establish this RTC admission condition.

Controlled A/B on one owned real API/PostgreSQL/Redis/LiveKit stack:

1. Fresh registry heartbeat: connect and reliable data publication PASS.
2. Change only `Stats.UpdatedAt` to six seconds old: handshake500, validate200.
3. Refresh only that timestamp: same lease and JWT connect; participant1 restored.

Baseline causal receipt SHA256:
`adde72842054a69ace1f4d3b296e67055f2bcfa169fb4502729838ec1f0984ed`.
Source stability and owned cleanup PASS. Baseline tracked application source was
unchanged; its worktree fingerprint included an explicitly untracked dependency
symlink to an existing locked npm installation. Candidate acceptance uses a
separate clone with a real `npm ci --ignore-scripts`, not that symlink.

## Correction and negative controls

The outage controller now reuses its existing four-attempt/25-second recovery
bound for initial/pause connects, with one-second delay and credentials acquired
outside the SDK exception handler. It retries only typed signal-connect
ConnectionError reason6 with a confirmed failed handshake500/502/503/504.
Unknown failures, API credential denials,401/403/429, cancellation and data
publication failures remain immediate failures. Successful recovery still
requires actual SDK connect, reliable data publication and the original roster.

Finite handshake diagnostics are generation-fenced; validate200 is never used
as readiness. Authorization statuses win conflicting observations. Public
failure artifacts retain only allowlisted source/type metadata. Receipts require
finite recovery measurements and attempts1..4. Original twenty-case ordering,
false-empty checks,503/no-cookie rules, three load repeats and resource limits
are preserved. No general test retry or threshold increase was introduced.

Candidate controlled trigger: real handshake500 recovered on attempt2 in1.114s,
participant1. A deliberately invalid JWT signature produced real401/reason0 and
stopped after exactly one credential/connect attempt. Then80 real fresh-Room
cycles passed, including data publication and presence; cleanup/stability PASS.
Candidate receipt SHA256:
`cf36631eca784e34f90613621e79f32eac7627caf4ae1967eee0a73a1e1d9dd5`;
private harness SHA256:
`9c3c6110c987fae17083ce803c04a5b2dcc39b8c75b71fc1adf4367393271c3f`.
Candidate source fingerprint:
`aa887882dc77f1f323b9053b4bf1002bb78d4563 worktree-sha256=d73ff265db0a9b51407f75dd7ad53e7e3492c71832d0d4b164a9b4c30061fc8d`.

Focused regression RED was retained before implementation (missing helpers,
then27 receipt failures and the unrecognized finite failure type). Focused
GREEN:20 Python tests, including three actually executed Node parser tests.
The first candidate private harness had a duplicate diagnostic argument and
failed before the assertions; that receipt remains separate. Only its event
writer was corrected, not source behavior or the trigger assertions.

## Remaining acceptance and delivery

Full dependency-outage controller PASS:20 cases, three40-second load repeats,
265.675s total, source stability/owned cleanup PASS. Real Redis process restart
recovered handshake500 on attempt2 in1.109s. Fanout counts677/685/701, errors0,
p95 5.315188/5.765283/5.039738ms; original500ms bound retained.
Receipt SHA256: `37e3ba5ce0fba1371cb8bd10f57e6962f3e15dd0d593632ec6fbd80cae3b87ce`.
Standalone WS/session PASS:22 cases,77.512s, source stability/owned cleanup PASS.
Receipt SHA256: `c81b5a93d2b01cfef1d7e7e01814ed700fdda1c60af72b44e5b92acc7187072c`.
Native Contracts PASS:2009 Python tests with28 existing conditional skips, then
the native toolchain/dependency/link/Compose/schema/traceability/workflow/SBOM
checks. All code and direct regression inputs match the tested Linux candidate;
subsequent edits only complete this evidence, plan and QA README text.

Exact-head hosted CI and matching merge-tree verification remain required before
merge. Delivery observations belong in #648; local checks cannot attest them.

## First hosted run: separate selector producer defect

Run47412061251 on head040add0417a7249f4dd67c4d6f117adae7d6d3f1 completed
all24 component/runtime jobs successfully, including Windows GUI/SFU. Its
`ci-required` failed: component ownership was uncertain (all component gates),
but the independent risk map knew the QA leaf and emitted only `ws-session`.
The strict final validator correctly requires every actual profile when
component ownership is uncertain. New producer tests reproduce both QA paths
as RED. The producer now expands to the existing full risk fallback in that
case, including release/physical obligations. Known component routing retains
its reviewed selection. The final gate and selection maps are unchanged.
Focused producer/selector/gate checks31 PASS on Linux and Windows; fresh native
Contracts2011 tests/28 existing skips and all verifiers PASS. This correction
requires fresh CI, not a retry of the failed gate.

This verifies QA signal/data recovery, not microphone capture, physical
audibility, installed-client/Apple acceptance, production restart or rollback.
Those parent #648 gates remain open; this packet must not close the whole issue.
