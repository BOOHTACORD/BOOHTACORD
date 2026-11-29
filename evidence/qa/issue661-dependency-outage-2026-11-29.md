# #661 dependency outage — baseline and implementation evidence

Base: `b23fe233f187d2a0fe0446a1eb0b67d1ec6da1d1`. This packet completes the remaining finite API/security dependency matrix; no production faults or deployment are performed.

## Reproduced source defects

On unchanged master, an authenticated `/me` request during a paused private PostgreSQL returns500 after5.003s with no Retry-After. A text-message INSERT blocked after successful authentication exceeds9.009s and ends only at the fixture client's timeout. No record was committed in that interrupted baseline.

The session service now marks actual session-store errors, which Require maps to503/SESSION_UNAVAILABLE, no-store, Retry-After1 and no new cookie. Invalid credentials retain401; arbitrary middleware errors retain500; existing realtime/voice-specific responses and Optional remain unchanged. TEXT/DM persistence has a separate5second child context; timeout becomes503/MESSAGE_UNAVAILABLE. Existing client message IDs provide idempotent retry. Healthy WS/media lifetimes and upload streaming are not wrapped by this budget. OpenAPI documents the shared dependency response for84 previously unlisted protected operations; existing503 responses are preserved.

Five focused regressions fail before the correction and pass afterward under race detection: both service budgets, both public message error responses and the real session-service error path. The first actual corrected pilot passes DB pause/recovery, post-auth locks/no late commit/idempotency, active Redis/SFU pauses and an SFU process restart.

## Historical fanout failure class

The retained old aggregate reports653observations/1fanout error and a spike phase with2errors, but contain insufficient per-operation evidence to assign that exact failure retrospectively. A new deterministic native test reproduces a failure class: the HTTP201 body is received, then the fault phase expires just before the actual message-created frame. The old driver falsely marks fanout503. Missing-delivery control correctly fails.

The driver now observes an accepted201 against the still-live parent profile, retaining Socket.Wait's original5second deadline, delivery matching, every status/SLO assertion and zero-error criterion. Normal callers retain their original context. Both delivery-after-phase-expiry and missing-delivery controls pass; the complete load/native socket packages pass under race detection. Three unchanged real40second/two-account fault profiles are mandatory runtime acceptance, not a substituted unit proof.

## Acceptance discipline

The first full local controller rejects immediate ICE rejoin after Redis process restart. It is retained as FAIL with stable sources and successful owned cleanup; the recovery scenario now measures bounded manual rejoin (at most4attempts within25seconds) rather than assuming the SFU re-registers synchronously with Redis PING. Pause cases still require explicit unavailable status and no false empty roster. Cold process recovery explicitly disconnects/rejoins the synthetic peer; seamless RTP is not claimed.

A later local run was interrupted by an unclean WSL shutdown and has no complete receipt; it is not accepted. The full native Go command also encountered PostgreSQL shared-lock exhaustion at high local package concurrency; all original outcomes are retained and the entire suite is repeated with2parallel packages. A split test helper's missing import and a generated tracing inventory mismatch were corrected before final acceptance. None of these failures are turned into PASS by modifying assertions.

Final gates: `.out/dependency-outage/report.json` must have all20cases, exact source/API binary hashes, source stability and owned cleanup; complete backend must have0skips/failures. CI requires this second report in the existing900second WS profile, with all peer profiles, UI captures, privacy and original-attempt verification retained. The tracker records final exact-head CI, remote master verification and any remaining gate; do not infer deployed/physical/media capacity from these API tests.

## Final local acceptance

Frozen Linux runtime passes all20cases in267.607s,346source hashes, API SHA256 `c4ad24a478a582d516f51d8b6d40070a9e47c7b0eee2403a25645c967056df41`, source stability PASS and owned cleanup PASS. The3fault repeats deliver681/697/681events,0errors, p95 5.228/5.173/5.214ms against the unchanged500ms limit. Full real-PostgreSQL backend:2183PASS/0SKIP/0FAIL with2parallel packages. This receipt precedes final contract whitespace normalization and CI unit-test placement; fresh committed-source hosted acceptance remains required. The old interrupted run is excluded; one stopped Docker metadata entry remains uninspectable on this local daemon and is not claimed cleaned.

## Hosted publication failure retained

CI2334/run46304280183 on09c0952f completes all4WS operations but rejects public collection with ValueError. The original WS report remains PASS/178.872s; the new dependency operation exits successfully in292.006s, but its rejected/unpublished report is not accepted. Reproduced locally: the unchanged secret filter treats the native aggregate route key `session` (a statistics object) as a credential. Public load reports now encode all route names as list values, preserve every statistic plus the original raw-report SHA256, and still run the unchanged privacy filter. Positive statistics preservation and negative real-token controls reproduce RED/GREEN; the ordinary collector includes this payload. No privacy exemption, runtime threshold or test result is relaxed. Fresh exact-source CI remains required.
