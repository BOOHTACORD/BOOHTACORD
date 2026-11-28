# Issue 661: isolated logout, revoke and account switching

Dates: 2026-11-28–29 (Moscow). Base: `8adbc439d88c9fe5b3d79703a0566c65ede51b73`.
Scope: synthetic browser accounts on disposable PostgreSQL/API/TLS/WebSocket.
No production mutation, physical-device, native-client or capacity claim.

## Reproduction before changes

Eight neighboring Web tests and focused Go packages passed on the base. Actual
API/browser witnesses then failed: stale account A logout revoked current B;
an unchanged delayed protected A response restored A's cookie after B login;
literal logout in the stale A workspace also revoked B. Request responses were
held and delivered unchanged, without mocked API bodies, cookies or statuses.
Retained privately: `.out/probe-before-r2.log`, `.out/probe-before/probe.json`.

Focused new regressions failed before the correction: Web ordering four cases,
Go account guard and protected-cookie two cases. Additional regressions caught
blocked BroadcastChannel construction, expired-session cleanup and private
response caching. The inactive-session path must still run authoritative
revocation/outbox cleanup rather than merely returning an apparently successful
logout. Private response and current-session request cache directives are now
explicit. Original cookie/Origin/ACL checks and legacy logout remain supported.

## Correction and compatibility

Ordinary authenticated replies do not reissue request cookies. Login and explicit
session restoration retain persistent cookies and existing absolute/idle expiry.
Guarded Web logout checks the displayed account and never writes a cookie;
legacy callers without the optional header retain ClearCookie behavior. The
header is an account fence, not an authorization grant. Web cookie operations
share an origin Web Lock, cancellation and a bounded 20-second budget; unsupported
Web Locks fall back only to document-local ordering. A fixed BroadcastChannel
change signal refreshes sibling documents without publishing account identifiers.
Denied BroadcastChannel access does not prevent login. Flutter production code
is unchanged; mixed old binaries and cross-tab fallback are not proven here.

## Verification status

- Initial fd8214aaf frozen actual matrix: PASS 22/22 at 1440 and 22/22 at 393; source stability PASS and owned cleanup true in both reports.
- Registered ten-feature run completed all 36 stages: two fixture profiles FAIL, all other stages PASS, including both actual API/SFU widths and source stability. Scoped source-resolution screenshot review PASS; wider gallery visual_review stays NOT_RUN. Corrected complete profiles PASS: accessibility 163/163, chat 89/89. The old aggregate FAIL is retained; this is a scoped rerun of the two repaired profiles, not a rewritten aggregate.
- Full Web unit suite on Windows: PASS 2132 tests / 614 files. Production build PASS with the required isolated VITE_PUBLIC_ORIGIN; an earlier missing-origin invocation failed configuration and is retained. Focused Go packages PASS. Native Contracts rerun PASS after its first run exposed the missing optional-logout-header companion in the OpenAPI parity rule. Eighteen focused parity/mutation tests now PASS, including RED then GREEN for mandatory-vs-optional logout and preserved mandatory resource guards.
- Exact-head hosted CI and expected-head merge are required after this local snapshot; their outcome is tracked on issue #661 and its linked PR. No advance CI/merge PASS is claimed here.

Native Contracts completed successfully: 1901 Python tests with 28 existing
environment-guarded skips, 138 public API operations, 4 private exclusions and
39 traced requirements. Contract, workflow/SBOM, topology, dependency and Compose
verifiers passed. Skipped unit fixtures are not runtime/device acceptance.

## Browser fixture failures and bounded diagnosis

The registered ten-feature run retains its original FAIL. Accessibility's DM
search scenario replaced the DOM without unmounting the initial production App,
leaving background requests alive. Three unchanged candidate repetitions gave
two FAIL and one PASS; the exact base gave three PASS. The identical scenario
with native App unmount before replacement gave three PASS. It is now extracted
to `clients/web/tests/accessibility/dm_search/` (42/51/77 lines), preserving every
original assertion and all other accessibility scenarios. No product code was
changed for that fixture diagnosis.

The chat history multiple-editor scenario also failed. Three candidate repeats
failed; the exact base failed twice and passed once. Paging preserves the
viewport anchor, so a cached parked editor need not yet have a visible row.
Explicitly returning the viewport to the edited row passed three repeats with
the original unsaved-value, selection, cache and DOM-identity assertions intact.
The test now makes that viewport return explicit; no retention behavior changed.

Complete corrected accessibility/chat profile reruns: PASS 163/163 and 89/89, respectively. Other registered
profiles and actual-stack outcomes remain separately recorded; the old aggregate
FAIL is not rewritten. No test was removed, skipped or given a broader timeout.

Preliminary run r5 passed all then-existing 21 cases, source stability and owned
cleanup; it predates final hardening and is not final acceptance. Earlier r1
failed type checking, r2 failed its last UI switch, r3/r4 failed early transport
setup. Their logs and reports remain retained; no retrospective PASS is claimed.
The fixture now uses the existing initial GET readiness barrier, without retrying
login/mutations, increasing quotas or bypassing authentication. Initial diagnostic
Python import failure was setup-only and retained separately.

Issue 661 also contains unrelated NAT, upload, outage, quotas and negative-auth
obligations. This scoped result cannot close that broader issue or those gates.

## Captures and retained setup failures

Source-resolution review of all four final PNGs: B account and member role visible in the footer; desktop in-page profile shows B. Responsive navigation intentionally covers the profile. The first delayed-profile capture includes pending maintenance/roster UI, so it is identity-isolation evidence, not general connectivity acceptance. No screenshot baseline was approved.

- 1440: account-switched.png `5ac96594d5230408a5e130347967c7b2d829c861666a4a39b55fe45af96a6fca`, inpage-switched.png `0d0deca7c996850e9250a4f4a5a1af3049b71a179152e8bab015148615307244`
- 393: account-switched.png `43ade6a42686c4e1921dc6e8fce997813e15a5d982784d3980723560d253c09d`, inpage-switched.png `33682eb817336cab39d963c147dbdbd654e00bad3cb4394fee5b3e5f1734a1f6`

The initial registered invocation rejected an incomplete feature selection (chat/voice omitted); the corrected run selects all ten affected features. Windows invocation of Linux CI routing tests hit unavailable fcntl; the Linux native suite remains authoritative. These setup failures are retained rather than relabeled PASS. The final contract companion changes no product/runtime matrix source; explicit bound runtime hashes remain the same.

## Initial source binding (fd8214aaf)

- 1440: 28 runtime/harness source files unchanged; manifest `5fc44cb919eba854496666a78162c0d151a2fe51ebf49dd1199fbf1d70dfcb52`; report `5fecb48f77ee3ead2051a5117856491f9bef426cd71806a998f0543a2ac2c2e3`.
- 393: 28 runtime/harness source files unchanged; manifest `5fc44cb919eba854496666a78162c0d151a2fe51ebf49dd1199fbf1d70dfcb52`; report `28e0107bc4e64ad8fac85305e37180ef2ad28ce6d910435a302617ffbe4147d5`.

The corrected DM fixture screenshot was inspected at source resolution: narrow conversation and composer stay in the viewport; expected mock-ID reaction errors remain visible. It is not general DM/reaction visual acceptance. Capture SHA-256 `30a6409f642d172802a83ac44b45fb25b20dfc15b22fac5a6a5813d3c0bf99cf`. No baseline or assertion was relaxed.

## CI cache-policy correction

Initial PR #864 CI run 46192732248, head fd8214aaf: backend database profile reported 2111 PASS, zero skipped and five FAIL. All five unchanged media API tests exposed a real compatibility regression: generic auth no-store overwrote the outer private, no-store, max-age=0 policy. Local reproduction retained `.out/media-cookie-red.log`. The original five assertions remain unchanged.

A new middleware table regression failed before repair. The auth helper now preserves an existing exact no-store directive (including the route privacy policy), and replaces absent or cacheable policies with no-store. Require and Optional both keep authentication semantics. Focused auth plus all three affected media API packages PASS. A 23rd real runtime case now checks the revoked-cookie media response remains401 with the existing private cache, Vary:Cookie and nosniff policy. Final 23-case matrix: PASS at both widths, source stability PASS and owned cleanup true. Refreshed focused Go and full Native Contracts PASS. The five original media tests were not changed.

## Final cache-policy source binding

- 1440: 23/23; 29 unchanged bound files; manifest `9750ca7b52d1aee7708fed5b05916a1c9d13b45257276ab3121ccf0330ef7e0a`; report `bc8c6dda6906db1281a97e97909f739ad095121f2dfcb2e2e4bd8a8d59ab751e`; captures account-switched.png `4afa7d8c29e1d2ca2a528d6443438e15b7ff06ed14f4db04312919162090e6a6`, inpage-switched.png `3be7f694b65458909f0485bc39253f302c239b0972621867425c9e0866a13d9d`.
- 393: 23/23; 29 unchanged bound files; manifest `9750ca7b52d1aee7708fed5b05916a1c9d13b45257276ab3121ccf0330ef7e0a`; report `fb73e3a4ff1d064a684a6401d73611d42ef70ac77942ce2d9f0f287a6e1db7ca`; captures account-switched.png `31e1e9ecc644b344ba5fc55c66e313792fd1cba4610e4fa7399c4f97903bd013`, inpage-switched.png `21caca0065392d5bb79cb0137aec9cc5b8c729428784622e31435bb19f8915a3`.
- All four new PNGs inspected at source resolution: B/member footer and desktop B profile remain correct; responsive drawer covers the profile. Pending maintenance/roster UI remains outside this identity-only visual claim.
- Initial CI load/faults failed its existing fanout criterion with one503 among694 deliveries (p95 4.868477ms). The failure is retained, not attributed to the cache fix. Exact unchanged local faults profile,2 synthetic accounts/40s: PASS, 725 fanout deliveries, zero errors, p95 3.731602ms, owned cleanup true. Original one-error cause NOT_ESTABLISHED; thresholds and driver unchanged. No NAT20/capacity or full outage acceptance claim.
