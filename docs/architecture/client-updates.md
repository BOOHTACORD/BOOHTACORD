# Client update flow

The runtime catalog is `deploy/client-updates/catalog.json`. It is operational
state, separate from downloadable attachments and user data. The API reads at
most 256 KiB and 64 selectors, rejects unknown JSON fields and unsafe URLs, and
reloads every ten seconds. An invalid update leaves the last valid snapshot in
service. A cold start without a valid snapshot returns `503` only from the
update endpoint.

The public response contains no account or deployment secrets and always uses
`Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. Web HTML uses
`no-cache`, hashed assets are immutable, and missing hashed assets return 404.

The clients compare immutable release ID/order rather than display version
text. `published` carries one complete target; `disabled` and `unconfigured`
carry `null`. Android and Windows direct actions open a browser page. Web reload
checks current policy and build info again, warns about active work, records one
attempt in session storage, and then performs one user-confirmed reload.

## Keeping the website and client selectors aligned

The [download page](https://boohtacord.github.io/BOOHTACORD/#download) reads the published direct/stable targets from the same repository catalog after merge. Without the catalog, links lead to platform release searches. Each guild API serves its own installed revision until an approved server release.

- When changing `builds.web` in [client-build.json](../../contracts/client-build.json), run `python -m tools.release.client_updates.sync --write` and review the diff. CI rejects stale Web identities and tests the actual landing script. Production smoke compares the installed receipt and public update policy.
- [Sync client catalog](../../.github/workflows/sync-client-catalog.yaml) runs after successful native release workflows or manually on master. It verifies published tags, manifests, file sizes and digests for Android and macOS. A newer source build alone never promotes a download.
- On drift the workflow reports failure and retains `catalog.patch` for review. Apply a matching patch with `git apply --check catalog.patch` then `git apply catalog.patch` or regenerate with `python -m tools.release.client_updates.sync --published --write`. Recheck with `python -m tools.release.client_updates.sync --published`. Review and merge through normal CI. The job has read-only access and cannot approve a deployment.
- Windows requires [signed promotion](../../.github/workflows/promote-windows-client-update.yaml) for the published Setup and updater. Never replace a signed target, re-enable a withdrawn selector or reuse an order through bulk sync.

Operators validate a catalog with:

```text
python -m tools.release.client_updates.catalog validate --path deploy/client-updates/catalog.json
```

Promotion and withdrawal additionally require the expected catalog revision and
the exact four-part selector. The command writes through an atomic replacement.

The private API Prometheus registry exposes catalog validation health. The
`voice_platform_client_release_catalog_reload_total` counter records successful
and failed validation attempts, including successful validation of unchanged
bytes. `voice_platform_client_release_catalog_valid` reflects the latest
attempt. The last successful validation refreshes
`voice_platform_client_release_catalog_last_load_success_timestamp_seconds`
and `voice_platform_client_release_catalog_revision` identifies the retained
accepted snapshot. A zero timestamp means the process has never validated a
catalog successfully. During a failure the public update endpoint can still
serve the retained snapshot. Read these metrics through an authorized private
scrape; absent series are unknown and the API metrics route remains private.
