# Login privacy acceptance (#661)

Run `python -m tools.qa.login_privacy.run` from the repository on the pinned
Linux QA environment with local Docker. No credentials or external URL arguments
are accepted. It uses existing ownership-checked API/PostgreSQL/Tempo/Caddy
fixtures, temporary database/storage and loopback ports 4810, 4812 and 4820.
It does not deploy or contact production, and requires no SFU or browser.

The 39 ordered observations require unknown, wrong, blocked-wrong and
blocked-correct credentials to have identical public status/payload/header
signatures (excluding the unique request ID), no cookie, and one real KDF.
Three independent budget families each run eight attempts with alternating
login case, two pre-expiry denials with zero KDF, then recover after the actual
Retry-After wait. API restart occurs only between independent families, never
inside a measured window. Defaults remain 8 attempts / 30 seconds per login,
32 / 5 minutes per source and 200 / 5 minutes per deployment process.

The blocked fixture is registered and banned through the actual APIs; its
previous session must stop authenticating. Rejected attempts must create no
session rows. Foreign Origin must still fail, while the active account creates
one session and authenticates. HTTP has a 10 s deadline and no automatic retry.
Measured latency is a bounded runtime observation, not a constant-time claim.

Reports contain finite case names, aggregate counters, timings, hashes and
boolean cookie observations. Passwords, cookies, account IDs and response bodies
stay in memory. Source stability and ownership-checked cleanup must pass.
Existing CI lifecycle acceptance runs this controller and publishes its report
with the source revision. No client UI, physical media, NAT20, upload, WebSocket
quotas, infrastructure-fault or full #661 completion follows from this receipt.
