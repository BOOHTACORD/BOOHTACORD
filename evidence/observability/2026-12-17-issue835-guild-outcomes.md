# #835 · Guild settings events and source inventory

The source-catalog correction was verified on
`3b9094fb8511f32c55c614095d022c2eef7d1524` (tree
`5ad8179e89a5477766061cfc260e1a590bd39ae2`), [PR #978](https://github.com/BOOHTACORD/BOOHTACORD/pull/978).
It inventories all three conditional events from the existing guild settings
HTTP middleware. The original catalogue test failed with only one of three
records. The corrected catalogue contains 316 records.

## Local API and stored event confirmation

An authenticated API session used synthetic settings in disposable PostgreSQL,
the real API, Collector 0.161.0, Tempo 2.10.3 and Grafana 13.3.0. Nine requests
covered individual and combined changes, invalid name/welcome/AFK input, stale
revision, and a controlled failed database update. The failed-write trigger
was removed before teardown. Negative inputs preserved the database revision.
The exact source version was present on the stored API spans.

| Static event base | 2xx | 4xx rejected | 5xx failed |
|---|---:|---:|---:|
| app.guild.name.updated | 2 | 2 | 1 |
| app.guild.welcome_settings.updated | 2 | 1 | 1 |
| app.guild.afk_settings.updated | 2 | 1 | 1 |

All 13 event observations were verified by the original stored trace and
exact event-name search. The 4xx parent spans had no OTel error status,
the 500 parent span had Error, and all event bodies were empty. A clean
store returned no matching events. The first local harness attempt could
not parse the empty login 204. The second verified all nine stored HTTP
cases and failed the final exact-search comparison. A new clean run used
canonical 32-character trace IDs and an explicit time window and passed.
All owned resources from all three runs were removed.

The sanitized successful receipt SHA-256 is
`8eb1909b8c8bc916e66a8b0f3667cb12cb74d4174d7412ca2179c1a1a6ffb536`.
The 53 catalog tests, catalog generator check, Go HTTP trace tests and
native Linux Contracts on the exact staged tree passed.

## Source review boundaries

The 316-record catalog source review verified 367 normalized producer hashes
and 353 declared panel or alert references. There are 142 declared-consumer,
120 consumer-needed and 54 potentially-unused records. Candidate queries
and conditional parent-panel references require independent runtime checks.
The private API scrape target is absent from default collector-only wiring.
No signal was retired based on absence of a declared consumer.

The source review SHA-256 is
`ae777e7219e2b441846980bb981d0bd22e9dccbd60521d68aba557aae30f4fc1`.
The extension over all 15 first-parent merges after `1408bf2ec`
through master `a2984b640` has SHA-256
`21f9da484b28f66b41ffb429cec1382b1f20c4481f56de914b85dcd2e2524503`.
Historical per-PR semantic review and closed-unmerged inventory are incomplete.
These machine-readable local artifacts contain source paths and static
queries only. Production Grafana and deployed delivery remain unverified.
