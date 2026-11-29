# #661 NAT20 and login admission

Run `python -m tools.qa.nat20_admission.run` on the pinned local Linux Docker
environment. The controller owns disposable API/PostgreSQL17.6/Caddy2.10/Tempo
containers, loopback ports and synthetic accounts. No production target or
credential arguments exist. The complete production Caddyfile and all default
login limits are used; no rate or KDF parameter is raised.

Two20-account cohorts run forward through TLS/Caddy and in reverse through an
owned private trusted-edge role. Issued cookies and actual session identities
must all be independent. The source limit32 and process limit200 are exercised
with exact overflow; the latter races16 requests for8 available admissions.
Malformed admissions reach400 with zeroKDF work, while source rejections cannot
consume process quota. The actual10000-entry source store is then filled,
fresh keys fail closed, and protected/existing budgets must not be evicted.
Midpoint and recovery use the real300s windows, including the last-created
source entry; there is no restart, clock replacement or database time mutation.

Other independent families check8/account/30s across sources, neighbor isolation,
finite churn and real expiry; trusted/untrusted/repeated/malformed/oversized XFF
and normal Caddy spoof protection; and the existing12-request real KDF saturation
controller with capacity4/queue0, typed503/manual recovery. API restarts occur
only between independent families. The ownership-labelled stack is removed.

The finite39-observation receipt rejects omissions, wrong outcomes, excess work,
cookie-on-refusal, lost quotas and premature recovery. Reports bind code/config/
controller hashes and stable source, expose only aggregate finite values, and
never publish IPs, login/account identifiers, cookies or credentials.
This is logical source-role acceptance, not physical router NAT, client UI,
upload/access, general WS/outage or production capacity acceptance.
