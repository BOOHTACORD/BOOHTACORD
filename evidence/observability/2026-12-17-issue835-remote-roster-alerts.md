# #835 — Roster alerts in the remote monitor

## Baseline and correction

On 2026-12-17, a read-only query against production Grafana's Prometheus
source found `boohtacord_incident_enabled=1`, the API collection timestamp
about 15 seconds old, and `voice_platform_voice_roster_ws_observation_enabled=1`.
All three series carried service version
`ce3e817d7f440718537bfd78f89d2bba6d4a91a2`. The old private Prometheus name
`voice_platform_incident_enabled` was absent from that observation.
The service/version/instance join returned one healthy producer.
Sanitized readback receipt SHA-256:
`3d90f6b91f2247ec1a7353d43592d4a70eb81e9aa2339b6475818e1bc8c839d4`.

At base `920aef92a42de91d1612149f33fc05d6b59d4718`, the telemetry-missing
rule used the private metric name and joined by service only. The remote
monitor also omitted the roster rule group. The new focused fixture failed
with no alert for a fresh enabled OTLP producer missing its roster marker.

The corrected rule uses the declared OTLP export-enabled marker and a
collection timestamp younger than 45 seconds. It matches the roster marker
by service, version and instance. The existing five-minute alert window is
preserved. The remote profile loads the four existing roster rules through
its read-only mounts and existing Collector scrape. The other three roster
alert expressions are unchanged. The generated signal catalog records two
OTLP consumer references and removes the private metric's former reference.

## Isolated monitor evaluation

Collector, Tempo and pinned Prometheus 3.11.2 ran with the real base and
remote Compose configuration, ephemeral loopback ports and owned resources.
All four scrape jobs were up and exactly ten loaded rules had health `ok`.
Two synthetic OTLP sources sent export enabled and fresh collection gauges.
Only one sent a roster observation marker. Prometheus stored two enabled
series, two collection timestamp series and one roster marker; the private
enabled name had zero series. The rule query identified only the missing
source, and the actual evaluator put its alert in `pending`. The other three
roster rules and the six previously loaded rules remained inactive.
The disposable stack was removed and all four owner-scoped resource counts
were zero. No production service or alert contact was changed.

Pinned promtool passed six existing roster fixture files, including the
expanded telemetry-missing fixture. At four minutes it did not alert. At ten
minutes only the expected missing instance/version fired. Healthy, stale,
disabled, absent-collection and old-version marker cases were covered.
Eight focused Python tests and rule/dashboard syntax checks passed.

## Receipts

- Actual runtime receipt SHA-256 `06dd67172964fcfc6826c7093dafa4be597a4963f857eb64e91fbfd4110eeadc`.
- Stable worktree fingerprint `7725b2ebf25f78f6e1c7f8ead59ee51b86f37cb4805cd308acae094c7a5cda36`.
- Promtool green output SHA-256 `e2f0d8011c954d8ee24270e339b84ad9233387acf5ac95622296ff9712a66ebe`.
- `compose.remote.yaml` SHA-256 `51dd39477686cf58ecd0d2b6d6ce4d26ff0b2ffa09e6b0275271e2c19e3bd291`.
- `prometheus.remote.yaml` SHA-256 `8c397daacad31d8b663f40790d01ee23e4e75512cfc1df14db2496259b7fe4ec`.
- `voice-roster-alerts.yaml` SHA-256 `ef3ed456ac2aad8f3e98f38be27868583b1c9a61ea93bdc8e92a481d5c7d1ea0`.

Production publication, firing and notification delivery remain open. The
live observation belongs to an earlier deployed API version, while the
synthetic gauge experiment validates candidate monitor configuration.
