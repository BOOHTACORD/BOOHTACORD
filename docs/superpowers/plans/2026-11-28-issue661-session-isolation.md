# Issue 661 session isolation implementation plan

> Execute inline in this session, one diagnostic or implementation packet at a
> time. Establish a failing runtime witness before changing product behavior.

**Goal:** Verify logout, remote session revocation and account switching against
the real isolated API/WebSocket; repair reproduced defects and deliver via CI.

**Architecture:** Reuse the existing owned PostgreSQL/API/TLS/browser fixture.
Only synthetic accounts and disposable services; preserve cookie/Origin/ACL,
revocation ordering and media intent. Keep all credentials and payloads private.

**Tech Stack:** Go 1.26.4, PostgreSQL 17.6, Vue/Pinia, Playwright 1.63, Chromium.

## Operating brief

- workflow_class=split_first; task_size=large; structure_mode=structure_no_rg.
- Base: master 8adbc439d88c9fe5b3d79703a0566c65ede51b73.
- Backlog leaf T-010 (registration/profile/session); dependency T-003.
- Diagnostic owner: tools/qa/client_lifecycle/sessions.mjs and its owned Stack.
- Candidate leaf: identity/logout_user; Web identity/logout_client.ts and
  workspace/logout_flow.ts are the exact UI-to-API edges. Follow only direct
  imports and session/revocation contracts if the witness identifies them.
- Hard limits: 120 lines per executable file; 16 production/direct test files
  per leaf. Preserve existing behavior and run its nearest typed tests first.
- No production mutations, real accounts, external notifications or saturation.
- Stop: source-bound matrix, regression before/after, native checks, exact-head
  green CI, expected-head merge, master verification and updated #661.

## Diagnostic packet

- [x] Preserve clean master and construct a separate Linux source environment.
- [x] Read current logout/revoke handlers, cookie contract and client bindings.
- [x] Baseline nearest existing Go/Web session tests, without changing them.
- [x] Run normal logout: old cookie HTTP and fresh WS admission denied; old
  authenticated socket closed; independent sessions/accounts remain usable.
- [x] Run remote revoke: exact owned session revoked; peer sessions survive;
  repeat revoke and foreign handles obey the existing HTTP/Origin contract.
- [x] Run same-document A logout/login B and delayed authenticated A responses;
  verify no A private state/event can enter B's workspace.
- [x] Run shared-cookie two-tab A/B switch followed by stale A logout/revoke;
  verify operations cannot terminate or mutate the unrelated current account.
- [x] Retain sanitized phase/status witnesses; select the actual failing leaf.

## Repair packet, only after a failure

Confirmed master witnesses: stale-account logout returns 204 and terminates B;
an unchanged delayed authenticated response reissues A's cookie over B; literal
logout from the stale A workspace also terminates B. Baseline: eight Web tests
and all focused Go packages PASS; owned resources removed. Initial harness
import failure is retained separately, not a product failure.

Implementation leaves: logout_user/api account guard + its auth_routes binding;
authenticate_session/api must stop rewriting cookies on ordinary protected
responses. Keep persistent legacy restoration at /auth/session. Serialize Web
cookie-changing auth/session/revoke/reset operations with one origin Web Lock
(document-local queue fallback), and bind UI logout to its displayed account.
Exact new regression files: logout_user/api/account_guard_test.go,
authenticate_session/api/cookie_isolation_test.go and Web
identity/authentication_flow/cookie_ordering.spec.ts. Preserve existing tests,
document the cookie contract change, then freeze and repeat the runtime matrix.

- [x] Add focused failing typed regression for the observed owner/race.
- [x] Implement the smallest correction preserving legacy clients and secure
  cookies, Origin validation, server-side account/session ACL and revocation.
- [x] Run the regression and the original neighboring tests; no fixture bypass.
- [x] Register the new runtime scenario, source ownership and any changed HTTP
  contract. Regenerate native inventories with their owning generators.

## Verification and delivery packet

- [x] Repeat the complete scoped runtime matrix on the final frozen source;
  inspect screenshots and preserve source/capture hashes and cleanup results.
- [x] Run native Contracts and appropriate Web/Go checks; contract verifier if
  its schema changes, traceability if requirements/backlog change.
- [ ] Review all changed files and sizes; preflight with explicit attestations;
  commit only reviewed paths and open a ready PR against master.
- [ ] Await every selected exact-head CI gate and resolve actual failures.
- [ ] Merge using expected head; verify ancestry, tree and source hashes.
- [ ] Update #661 with scoped PASS/FAIL and remaining matrix obligations;
  this packet cannot close unrelated NAT/upload/outage/security gates.
