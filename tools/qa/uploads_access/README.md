# Isolated uploads/access acceptance (#661)

Run `python -m tools.qa.uploads_access.run` from the repository root on Linux with the pinned project toolchains and local Docker. The only accepted network destinations are owned localhost TLS/API port pairs 4910/4920 and 4930/4940. An occupied pair fails before startup. Never point this controller at production.

The controller builds the current API and uses private PostgreSQL17.6, the full production Caddy configuration with a local certificate, synthetic accounts/cookies, and an owned tmpfs volume. It needs no LiveKit or external object store. The limited-volume case preserves the production 2GiB/10% reserve; production limits and clocks are never overridden.

Acceptance covers mixed text/DM concurrency2/account and16/global, rate budgets10/account,200/source,5000/global per300seconds, real recovery without a restart, actual byte limit25,000,000 (including chunked bodies), aborted bodies, metadata/file cleanup, publication ownership/target, participant-only DM download/history/search/preview, safe active-content downloads, normalized PNG previews, deleted messages and both existing archive modes. Revocation, expiry, account block and target changes are applied after body admission and before commit. A valid sibling session remains usable after logout.

Independent timer requests observe the actual60second idle and900second hard limits while the latter keeps making progress every15seconds. Timer execution overlaps the main matrix, but uses a separate API/database/network/volume. Root cleanup checks the exact owner label only after both stacks finish. Reports contain finite case names, counts, statuses and hashes, never identities, cookies, file contents or storage keys.

The report in `.out/uploads-access/report.json` must have the complete ordered matrix, `PASS`, stable source hashes and successful owned-resource removal. CI uses a separate `uploads-access` runtime profile with1800seconds; existing profiles and UI screenshot gates retain their budgets and requirements. These API checks do not claim physical-device/media, release or production deployment acceptance.

Focused regression commands:

```sh
python -m unittest tools.qa.uploads_access.test_client tools.qa.uploads_access.test_receipt tools.ci.actual_acceptance.uploads_profile.test_profile tools.ci.actual_acceptance.ws_profile.test_history
cd backend
go test -race -count=1 ./internal/storage/authorize_upload_commit
```

The Go suite requires `VOICE_PLATFORM_TEST_DATABASE_URL` pointing to a disposable loopback PostgreSQL fixture. A skipped DB test is not acceptance. It tests real session/account row-lock interleavings in addition to active/revoked/expired/idle/mismatched/blocked principals. Real credentials remain in memory or stdin.
