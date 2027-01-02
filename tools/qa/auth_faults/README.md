# #661 auth503 and deadline acceptance

Run `python -m tools.qa.auth_faults.run` on the pinned local Linux Docker QA
environment. Only owned containers and synthetic accounts are accepted. The
controller uses the full production Caddyfile at fixed localhost TLS, with a
private API and ephemeral PostgreSQL/Tempo. No production URL or credential
arguments are accepted. KDF parameters and admission limits are unchanged.

Both this controller and NAT20 restart the disposable API for the capacity
probe with at most 16 PostgreSQL connections, including three reserved for
session checks. All other starts use the default configuration. The host CPU
count therefore cannot shrink the pool below the twelve pending lookups. The
fixture holds the users table until PostgreSQL observes all twelve requests
or the 2.5 s rendezvous budget expires. A partial wave fails. Time behind
the lock counts toward the original five-second limit. The fault is released
before collecting responses. The probe still requires both real verification
and real AUTH_BUSY rejections. The healthy control and recovery share this same API instance.

The 32 observations cover twelve simultaneous real Argon2 login requests at an
owned temporary CPU quota, manual retry, maintenance/users/sessions locks,
paused PostgreSQL, two real client disconnects and a partial HTTP1 request body,
including early malformed-body and foreign-Origin rejection on keepalive.
Each failure preserves the existing cookie and creates no late session in the
held-lock scenario. SQL waiters disappear on disconnect; KDF ends with four
capacity slots, zero active work and zero queue. No login goroutine is detached.
Each independent fault starts with a fresh API; there is no restart between a
fault and its measured manual recovery. The actual five-second deadline is
tested without replacing the database or verifier. The HTTP deadline is10s;
the acceptance allows4.5–7s for timeout responses, retaining scheduling margin.

Native HTTP1 login4xx/5xx closes the connection so API and proxy return the early
response without waiting for an unfinished request body. Upload408, WS, ACL,
all other routes and global duplex behavior remain unchanged.

Reports expose finite cases, status/error-code enums, timings, aggregate KDF/
session deltas and source hashes. They never include passwords, cookie values,
account IDs or message bodies. All resources are ownership-checked and removed.
Receipt mutation tests reject incomplete matrices and false cleanup/work claims.
Actual lifecycle CI requires this source-bound report. Browser form regression,
physical clients, broader NAT/WS/uploads and outage acceptance remain separate.
