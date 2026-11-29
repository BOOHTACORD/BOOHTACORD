# #661: uniform negative login acceptance

Scope: unknown login, wrong password, blocked credentials and their admission
window. Base: `36611bf31b14a07e1762196c4a20bc7551f6418d` (master).
No production traffic, saturation or deployment was used.

## Preservation baseline and RED

On the clean base API, an owned PostgreSQL/TLS fixture registered two synthetic
members and blocked one through the real administrator API. The previous
blocked session then failed authentication. Unknown, wrong and blocked-wrong
credentials returned 401; blocked-correct returned 403. None had no-store.
Every eligible negative request performed exactly one real KDF; no cookie was
issued. Source stability and ownership-checked cleanup passed.

The original failed runtime report is retained under ignored
`.out/login-privacy-baseline/report.json`, SHA-256
`17ecb859fb01d33750246f0ca92c6ab79c6f8a2edbebbac1efaeb6ca01b8b1a2`.
New typed regressions failed for the differing 403 and missing cache policy
before implementation. Existing real/dummy KDF-count assertions are preserved;
the intentionally disclosed blocked response assertion now requires generic 401.

## Implementation and GREEN

The login HTTP adapter maps both internal rejection reasons to the same
`401 UNAUTHENTICATED` / «Неверный логин или пароль», and sets no-store.
The service, internal blocked accounting, password parameters, four-slot KDF
admission, general/failure budgets, Origin checks and session issuance are
unchanged. Validation/infrastructure failures stay 400/500. ADR-002 and only
the login OpenAPI operation document this policy; stale documented source
admission is corrected to the existing 32 / 5 min, not changed in code.

`python -m tools.qa.login_privacy.run`: **PASS, 39 observations** with actual
API/PostgreSQL/TLS, 50 matching runtime/harness source hashes, stable source and
all owned resources removed. Report SHA-256:
`670cdf7a225d1120ffeeecbec2cebf1166dbd94946c6f99e894d0ff7b2838b8b`.

- Four negative categories have identical public signatures after excluding
  the unique request ID: 401, same error/content type/cache policy, no cookie.
- Unknown/wrong/blocked-correct each admit eight normalized-login attempts in
  the real default 30 s window. Two denials perform zero KDF; the retry delay
  decreases rather than extending the window. Actual expiry restores 401.
  API restarts occur only between independent families, never inside a window.
- Admitted negatives perform one KDF; rejects create no session rows. Foreign
  Origin still returns 403, and valid active credentials create exactly one
  session with 204 and authenticate. Maximum observed login response: 46.882 ms;
  HTTP deadline 10 s with no automatic retry. This is not constant-time proof.
- Focused Linux Go: 101 passed, 10 database-dependent skips, no failure. These
  skips do not constitute database acceptance; the real runtime above does.
- Native Contracts passed, including Python 1902 tests with 28 existing guarded
  skips, contracts/traceability, dependency checks and Compose verification.
  Signal inventory (301), product-map and flow-contract checks passed.

The controller and its mutation-rejection receipt tests are mandatory in actual
lifecycle CI. The CI report must independently bind the exact PR source and
complete all 39 observations with cleanup. Required exact-head hosted CI and
registered Web results are recorded in the PR/issue after they finish; this
local evidence does not declare them passed in advance.

NAT20 (including the existing FAIL), distributed-source budgets, forced auth
infrastructure failures, full WebSocket/upload/outage matrices and physical
clients remain separate. This work cannot close all of #661.

## Registered Web acceptance

The registered Web command selected auth/chat/connection_status/idle_afk/screen/
support/update_required/voice, as required by the catalog diff. Unit/build and
every applicable browser profile passed except the initial screen-profile guard:
19 passed / 1 skipped because isolated publisher/viewer tokens were absent.
The original aggregate remains BLOCKED and retained, not rewritten as PASS.
The complete unchanged screen profile subsequently passed 20/20 with an owned
loopback SFU and temporary synthetic credentials; no test, skip condition or
threshold was weakened. The two real API/SFU journeys at 1440 and 393 passed,
including source stability and owned cleanup. Detailed local stage results are
retained in `.out/local-features/20261129-112041/report.json`.

Source-sized auth captures were inspected: manual 429 retry text fits the form,
password remains masked, network-failure guidance and the deliberate login
button remain visible. This scoped review does not approve the wider gallery,
physical clients or media quality. No screenshot baseline was changed.
