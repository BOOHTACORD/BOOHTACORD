# #835 — Guild setting outcome trace consumers

Date: 2026-12-17. This packet adds three setting-specific diagnostic tables to the existing `boohtacord-traces` technical row. The three event families share `PATCH /api/v1/admin/guild-settings`. Their conditional presence can differ for one request, including rejected and failed variants. The tables filter each exact family and display the parent HTTP result. Trace links provide the original events for inspection. Tempo returned an `event:name` projection even when it was omitted from `select`, so that ambiguous projected column is hidden; the constant route is also hidden, and the trace link is positioned immediately after HTTP status.

| Panel | Fixed outcome family | Selected traces | Other session | All / multiselect |
| --- | --- | ---: | ---: | ---: |
| 78 | `app.guild.name.updated` | 5 | 1 | 6 |
| 79 | `app.guild.welcome_settings.updated` | 4 | 0 | 4 |
| 80 | `app.guild.afk_settings.updated` | 4 | 0 | 4 |

Baseline `c2c072f1e15abb5e6a32461adabe83b0ab28f23a` local API/PostgreSQL/Collector/Tempo/Grafana reproduced 9 request outcomes (200, 400, 409, 500) and thirteen stored event matches, plus a separate session's stale 409. Query feasibility PASS SHA-256 `009a3c63ec9c0df777d04891610f53901cd2087b1cd65510c255a252a0034a33`.

The local candidate ran the actual provisioned dashboard UID and retrieved matching source targets and transformations from Grafana. The isolated final layout candidate, worktree SHA-256 `2d1308a1f9ca418f63d3c256c18903f93eb799fca3896da02ab4258f23a43fb3` on that base, passed all three stored search windows (15m, 6h, 24h). Incorrect user, version, platform and producer yielded no matching trace. The browser displayed 5, 4 and 4 clickable trace links in the respective tables, with seven headers each, HTTP status visible and both ambiguous event projection and constant route hidden. Source-sized table captures were reviewed; long IDs and the source version truncate in their cells. Exact receipt SHA-256 `6993d000b355c6a1fe2eb907445a6232977286a7eb6ac89700c5279ebbf749e5`. Source stability and all four owned-resource cleanup checks passed. The local Grafana data source contains only disposable synthetic test identities.

Focused regression cases for missing consumers, implicit event-name projection and link ordering failed before their respective corrections and passed after. Existing dashboard fields, filters, panels and UIDs are preserved. The source catalog now associates the three families with their specific tables and includes the three additional references for the normalized HTTP request row. Delivery runtime status remains NOT_RUN in source inventory. Production rollout, deployed Grafana readback and unresolved #835/#662 gates remain open.

After #982 merged, the candidate was moved onto exact base `2378b510c792d62659a6d05d99369de6bc8b9df4`. The dashboard/test/evidence candidate bytes were preserved across the branch sync and the catalog regenerated from the new base. The 51 focused catalog and dashboard tests and 316-record catalog --check passed. A structural comparison confirmed exactly four catalog records changed (three guild family consumers, one normalized HTTP request consumer list), category totals 145 declared, 30 operational-only, 87 consumer-needed, 54 potentially unused, and all delivery fields unchanged.
