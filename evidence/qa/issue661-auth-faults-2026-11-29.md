# #661: auth503, cancellation and bounded login acceptance

Base: master `2a8fce7523c1eaf8f3000f5541f4b6d627c47784`.
Scope: the POST login operation, including Origin/maintenance admission, body,
account lookup, real Argon2 and session persistence. No production fault,
deployment, password-cost/budget increase or detached login work was used.

## Baseline and RED

The unmodified master ran behind owned TLS/API/PostgreSQL containers. A real
twelve-request KDF burst at an owned temporary CPU quota produced ten401 and
two503 AUTH_BUSY, with ten KDF computations and no session on rejection.
Maintenance/users/sessions table locks and paused PostgreSQL each reached the
client's10s deadline without an HTTP response. Lookup did zero KDF; the blocked
insert did one KDF and no session. Recovery succeeded after releasing each fault.
Baseline report SHA-256:
`e8a653a6ce5e9a503c574624bf248b022e568ab98bb8a0a6b1d9cba979400e27`.

Typed RED reproduced missing server deadline, generic500 for dependency/timeout,
and a late successful stub issuing a cookie after cancellation. A real native
HTTP keepalive test also reproduced an unread body hanging response delivery;
both stalled JSON and early malformed JSON were witnessed before correction.

## Implementation

- One five-second context precedes Origin and maintenance. Earlier caller
  deadlines are preserved; request-body ReadDeadline is cleared after handling.
- Dependency errors, timeout and cancellation return safe503 AUTH_UNAVAILABLE;
  AUTH_BUSY and maintenance503 retain their categories. Controlled503 has
  no-store, no cookie and manual Retry-After1. Corrupt hash500, strict JSON400,
  Origin403 and uniform credentials401 retain their meaning.
- Infrastructure/cancellation does not charge the invalid-password failure
  window. Started general/source/deployment attempts remain limited. Tests
  cover deadline, cancellation and dependency outcomes followed by valid login.
- HTTP1 login4xx/5xx closes its connection in both API and native Caddy. This
  prevents Go's buffered-response flush from draining an unfinished request
  after deadline reset, including rejection before body decoding. HTTP2 does
  not receive a forbidden Connection header. Positive requests, other routes,
  upload408, WebSocket and global duplex policy retain their behavior.

The fixture runs the complete production Caddyfile with only a local TLS site,
owned API DNS alias and test CA configuration. The existing upload-timeout
response pattern is reused for login errors; this is not a proxy mock.
Relevant primary reference: [Caddy HTTP1 response/body behavior](https://caddyserver.com/docs/caddyfile/options#enable_full_duplex).

## Final local GREEN

`python -m tools.qa.auth_faults.run --output .out/auth-faults-final-text`:
**32/32 PASS**, 76 runtime/harness source hashes matched, source stability PASS,
all owned resources removed. Runtime report SHA-256:
`e268dc2656a916766cd7a03a58b06d24fdf95bd6ac15e3ce57e0d0fedfe1a734`.

The matrix covers actual KDF saturation/rejected-work counters, three table
locks, paused DB, two TLS client disconnects, partial/malformed/foreign-Origin
keepalive bodies and manual recovery. Timeout responses arrived near5s; final
slow-body503 took5049.203ms, early400/403 took48.818/44.442ms. Failed requests
preserved cookie and session count; releasing held locks after rejection did
not create a late session. SQL waiters disappeared after disconnect, KDF active/
waiting returned to zero with capacity4, and recovery issued one valid session.
API restart occurred only between independent fault families, never between
the measured fault and its recovery. No constant-time, capacity or media claim.

Focused Linux Go:116 passed/10 database-dependent skips; composition80passed/
1 database-dependent skip, no failure. These skips are not DB acceptance; the
real matrix above and the mandatory full real-DB CI are separate proof.
Native Contracts passed:1903 Python tests with28 existing guarded skips, plus
native contracts/traceability/dependency/Compose checks. The initial stale
signal-catalog test failed; native regeneration changed only the existing login
producer line/hash, preserving301 signals and their telemetry contract.

Initial incomplete-body FAIL reports are retained. One intermediate28-case
run was invalidated because source synchronization overlapped execution; its
source-stability FAIL is preserved. A later stable28-case subset passed before
the final32-case scope. Only the final immutable32-case receipt is accepted.

The controller and receipt-mutation tests are mandatory in actual lifecycle
CI. Exact-source hosted CI, downloaded artifact verification and registered Web
results are recorded in the PR/issue after completion, without advance PASS.
This evidence does not close NAT20, general WS/upload/outage, physical-client
or production-deployment acceptance.

## Registered Web

All30 registered Web stages passed, including2132unit/build, real API/SFU
journeys1440/393, the full20-case SFU profile with isolated credentials and
source stability. The first source-sized new-error capture showed a two-line
message pushing the mobile registration link past the card edge. Only the
server message and its browser fixture were shortened afterward; no client
production source changed. The complete auth profile then passed14/14, API
regressions passed, and the actual32-case matrix was repeated on final source.
Final mobile/desktop PNGs were inspected at source resolution: text fits, the
password stays masked and action/link remain inside the card. No baseline was
approved or rewritten. Broader gallery and physical acceptance are not inferred.

## Initial hosted gate correction

CI2325 rejected three new production paths without explicit component ownership.
They are now linked through `cmp.backend.login_boundary` to existing auth.session;
native ownership/26catalogue tests and regeneration checks passed. Existing
UNKNOWN platform states remain unchanged. No handler, threshold or test changed
for this correction. The missing upload artifact was secondary to the earlier
job failure; the exact pinned native Caddy upload suite separately passed all12
events locally with zero failures/skips and verified extraction-container cleanup.
The updated commit still requires a fresh complete hosted CI, not a blind retry.
