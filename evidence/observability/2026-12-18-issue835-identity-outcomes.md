# Issue #835 identity and welcome outcomes — 2026-12-18

**PASS — isolated authenticated product state, stored Tempo and Grafana.**

Base commit `d1b196ccd71d2f2415a28169d03ab79224b5d4b9`; tested candidate
source tree `be1f6722473992b30e0cadd162661ec421965b18` before this record.
The source identity matched before and after the disposable stack. The
repository-pinned Go API, PostgreSQL, TLS gateway, Collector, Tempo, Grafana
and LiveKit served four Web 1.0.56 browser contexts.

## Reproduced defects and fixes

- The guarded logout already authenticated the cookie and matched its account,
  but discarded the verified trace identity. Its regression first failed with
  zero correlated attributes. After verification of the account match, the
  handler attaches the private user/session attributes and uses the existing
  bound client metadata validator. Missing or inactive cookies, unguarded
  logout, mismatched accounts and dependency errors do not acquire a claimed
  identity. A mismatched diagnostic binding does not attach client claims.
- Reading an absent avatar returned 500 through the actual PostgreSQL adapter
  and read service, confirmed by the focused failing HTTP regression. The
  adapter returned the upload package's separate missing-avatar sentinel.
  Mapping the absent row to the read service's sentinel yields 404 for missing
  avatars and retains 500 for dependency failure. The unused duplicate
  sentinel was removed after verifying its callers. The actual browser
  removed the avatar, observed 404 on a fresh GET, and the stored normalized
  HTTP span had the real authenticated actor/session/version, 404 and unset
  error status. The read has its own normalized HTTP trace.

## Product and stored outcome evidence

| HTTP event family | Explicit HTTP results | Count |
| --- | --- | ---: |
| `app.auth.registered` | 201 × 3, 409, injected 500 | 5 |
| `app.auth.password_reset` | 204, reused token 400, throttled 429 | 3 |
| `app.auth.signed_out` | guarded mismatch 409, 204 × 3 | 4 |
| `app.profile.updated` | 401, 400, 200 | 3 |
| `app.profile.avatar.changed` | 400, 204 | 2 |
| `app.profile.avatar.deleted` | 401, 204 | 2 |
| `app.profile.password_changed` | 400, 204 | 2 |

21 governed event spans matched the normalized route, HTTP status, event
suffix and parent, with seven bound Web platform/version claims. Three
successful registrations carried the created account without a session.
Unknown identity remained unknown for reset, unverified logout and rejected
unauthenticated requests. Only the injected registration 500 was a server
span error in this set. A 22nd exact HTTP span confirmed the missing avatar
404 with unset error status and no identity-mutation event.

Four corresponding `registration.welcome` child spans and stored events
proved published, skipped_disabled, skipped_channel_unavailable and failed.
Both authenticated receiver browsers showed the published system welcome
through the realtime path. The message and mention were committed. The
unavailable channel fixture cleared the stale setting. The injected welcome
insert failure rolled back the account, with child db.committed=false and
failure stage database. Duplicate registration returned 409 and produced no
additional welcome span. Registration did not establish a session.

Actual product readback verified profile update, PNG avatar normalization to
128 × 128, protected deletion, and absence after deletion. Password change
preserved the current session, revoked a second session and allowed login
with the changed password. Reset revoked both sessions and allowed login with
the reset password. The reused reset token was rejected before the next
request reached the configured shared 429 limit. Guard mismatch preserved the
active session; correct guard revoked it; repeated inactive and anonymous
logout were idempotent. Access tokens, reset URL, passwords, private image
input and injected database error text were absent from the stored traces.
Existing private trace identity fields were used only inside the fixture.

## Grafana acceptance

Panels 88 and 89 extend the existing technical row. Seven HTTP families and
three welcome event families gain declared consumer edges. Normalized HTTP
and the existing registration.welcome span receive additional edges.
Producer/delivery declarations and previous panels are preserved.

Both panels returned all 21/4 expected trace results for 15m/6h/24h.
Individual actor filters returned 8/0/1/1/1 HTTP and 0/0/1/1/1 welcome
traces, respectively for the member, admin and three registered accounts.
Multiselect returned 11/3. Sessions returned 7/0/1/0 HTTP and zero welcome.
Web platform or exact client version returned seven HTTP and zero child
spans. Concrete account selection excludes rolled-back welcome IDs.
API version and producer matched all results; every wrong and mismatched
scope returned zero. Actual Grafana rendered all seven operation labels,
eight HTTP statuses, four welcome outcomes, true/false commit and enabled
fields, database failure stage, links and the full API SHA. Screenshots were
inspected at source resolution.

The five preceding receipts remain retained. Early fixture attempts
encountered an overescaped version assertion, an absent seeded text channel
and an incorrect reset-rate-limit expectation. A subsequent run captured the
failed avatar-deletion postcondition; its focused regression confirmed 500.
After the adapter fix, the exact final stack passed in 112.609 seconds and
left zero owned containers, networks, volumes or images. Fifteen targeted
Go packages, 75 dashboard tests and 26 catalog tests passed.

## Local verification artifacts

The ignored packet is `.out/issue835-identity-outcomes/`.

- `runtime.json` SHA-256 `d1afa2c8d4a0bde56e8143b140adf86749a7adf7529160e0bff8583eac398fb6`.
- `browser.mjs` SHA-256 `e7dbbe305221d6581aa4922587d8d417e648d3c897b376af65a5ff149c08a9f0`.
- `run.py` SHA-256 `93713d0c460f6f2c40b218c82e36b9e251e1a189cad789f8ddaa1d41b298df3e`.
- `grafana.mjs` SHA-256 `06de3baf3c2a5a45a31c40c1d1ba6103376c47a8a64728dd021f39eb599994ce`.
- 88 top/bottom SHA-256 `96810801907e552d3d0d9a0ff5bceeaffe52adbcf9f1a018129b97b5d1e4d357` /
  `b4bc816b858d88eca91f28a01b50cef9d35fdfb0ed9b7077378f4a535dad9344`.
- 89 SHA-256 `cc95f4afecb25e80508cbe96761f5cef2440519c9e5093ed9e6db7a871734ae0`.

Physical media, installed native clients, deployed dashboard readback and
production release are **NOT_RUN** for this packet. Issue #835 remains open.
