# #661 WS/session acceptance

`python -m tools.qa.ws_session.run` uses only owned loopback API/PostgreSQL17.6,
the full production Caddyfile and pinned standalone LiveKit. No Redis, egress,
production URL, account, recording or media payload is involved. Synthetic
sessions are seeded in the private database; this is not login acceptance.

The native Go/coder-websocket driver reuses backend/go.mod and streams cookie
bytes only through stdin. It continuously drains sockets and exports finite
status/count/close-code observations, never tokens or event/user payloads.
Two direct native parser/privacy tests run with race and no skips.

The22observations include session2/account5/deployment500 boundary races,
graceful/TCP release and reconnect, failed upgrades/Origin/auth cleanup,
1/10/100 steps and500connections held10s with API CPU/RSS/FD/goroutine/DB
samples. QA stop conditions: RSS<700MiB, FD<1400, goroutines<6000, DB sessions<64;
the API container also retains its2CPU/1GiB limit. These are fixture guards,
not a production capacity SLO or measured full SQL-query count.

Real table locks and paused PostgreSQL verify5s503/no upgrade/no cookie,
active1013close and same-process recovery. Logout requires1008within10s,
denied redial and a surviving sibling. Healthy sockets remain beyond5s.
A real Chromium/LiveKit data-only peer proves one actual roster participant;
paused SFU must yield explicit unavailable, never false-empty successful
snapshot, then a new truthful snapshot after recovery. No audio/video quality,
physical platform, client UI, broad uploads/outage or media capacity is claimed.

Reports bind runtime/config/controller sources, stable source and owned cleanup.
The shared browser peer reports only finite operation phase, SDK reason and
observed failed-handshake HTTP status; it never emits URLs, tokens or exception
messages. Standalone WS/session assertions remain one-shot. The dependency-outage
owner separately applies its narrow bounded signal recovery policy.
Receipt mutation tests reject missing/reordered cases, lost quotas, unsafe
success, late revoke and false-empty data. The separate ws-session CI VM has
900s; existing lifecycle/next/SFU budgets and capture requirements are preserved.
