# #661: uniform negative login responses

Route: split_first; implementation packet: `identity/login_user/api`.
Preserve the service's internal blocked result, real/dummy Argon2 verification,
Origin enforcement, session issuance, and production admission budgets.
No production deployment or broad security-gate closure belongs to this packet.

1. Reproduce unknown/wrong/blocked responses on clean master 36611bf in an
   owned Linux Docker API/PostgreSQL/TLS fixture. Record statuses, cache policy,
   KDF counter deltas and bounded response times without credentials or IDs.
2. Add focused regressions before implementation. Equalize the public negative
   response and prevent caching; preserve internal accounting and infrastructure
   failures. Update ADR-002 and the login OpenAPI operation only.
3. Run the same fixture with real production defaults: eight attempts per
   normalized login in 30 s, denial before KDF, non-extending Retry-After and
   recovery after the real window. Do not reset budgets inside a scenario.
4. Register this finite acceptance in CI, include source-bound reports and
   cleanup proof. Run native Go, contract and registered auth checks, review
   explicit changes, and run project preflight.
5. Open a ready PR referencing #661. Wait for exact-head green CI, merge with
   expected-head protection, verify master, then update the issue's bounded
   acceptance section. The broader NAT/WS/upload/outage checklist stays open.

Limits: target 100/hard 120 lines per new file; one rejection trigger family;
no root-wide discovery or unrelated refactor. Unknown runtime behavior is
preserved and reported. Stop when merged proof and the ticket are current.
