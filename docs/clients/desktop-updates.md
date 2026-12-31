# Desktop update delivery (#337)

The first client containing ADR-027's embedded publisher root must be installed
manually. Existing ZIP builds cannot acquire an updater through their old
open-download-page button. Windows users [run the per-user Setup once](install.md); macOS users
move the app into `/Applications` or their own `~/Applications`. Unsupported
locations fail safely and provide the official releases page.

Build with the shared native identity using `python -m tools.build.macos.run` or
`python -m tools.build.windows.run`. These restore hash-pinned official SDKs.
macOS additionally compiles and embeds the fixed-purpose recovery monitor;
`tools/build/macos/package.sh` seals/verifies the entire app and creates the ZIP.
Windows bundles the Microsoft CRT from the installed Visual Studio redistributable
folder beside the app, so the per-user install does not require a machine-wide
CRT installation. The recovery monitor uses the static CRT because it runs outside
that app directory. Windows produces both the ordinary directory and Velopack Setup/full NUPKG in
`.out/releases/windows`. The SDKs and build outputs are never committed.
The Windows build checks the exact installed packager version using
`dotnet tool list --tool-path`; the pinned CLI does not support `vpk --version`.
CI retains the measured native directory even if later packaging/recovery fails,
so a failed candidate can be diagnosed without presenting it as an approved release.

## Publisher custody and Windows promotion (#1020)

Use an independent, owner-operated signing workstation with OpenSSL 3. It needs
no active Mac session or production access. The owner must first make the
existing Ed25519 identity available under the approved custody policy. Keep it
outside the checkout with user-only permissions. Restrict signing to the owner
after review of the exact source commit, release and package. Never send key
material to a build or Actions machine, repository, log, artifact, chat or
production host. `clients/flutter/assets/updates/publisher.pub` remains the sole
publisher root. macOS `SUPublicEDKey` must match it. Apple distribution `.p12`
is separate.

If access is lost, stop promotion. The owner must restore access using the
approved recovery procedure and compare the public identity with the existing
embedded root. A different key requires the separate ADR-027 client migration.
The workflow cannot provision or recover publisher access.

1. Publish the exact Windows tag using the normal release workflow. The release
   must include its full stable Velopack NUPKG, Setup, stable feed, ZIP,
   manifest and SHA256SUMS. Export the GitHub release JSON to `release.json`
   beside the ZIP, manifest, SHA256SUMS and full NUPKG. Use an empty directory
   outside the checkout. Obtain files by explicit tag, never by latest. Check
   the tag commit against `source_revision` in the manifest and the reviewed
   release before authorizing a signature.
2. On the independent signing host, prepare the bounded public request from
   those files using the reviewed tooling. Use an approved future UTC expiry
   in `YYYY-MM-DDTHH:MM:SSZ` form. The example uses the existing 1.0.62+98
   release. No rebuild or tag move is needed.

```sh
python -m tools.release.windows_promotion.request \
  --directory "$RELEASE_DIR" --tag windows-v1.0.62 \
  --expires-at "$APPROVED_EXPIRY" --output "$RELEASE_DIR/request.json"
```

3. Review the request against the approved package. For 1.0.62+98 check
   `windows-direct-stable-r77`, 46,660,069 bytes and SHA-256
   `aa987edafa8f1f382b99d3600e529a7f94767795fede0b3d842df7910b850832`.
   Confirm the full filename and fixed download URL. Run the existing owner
   signer locally. `OWNER_KEY_PATH` names a protected file and contains only
   its path. Only the public envelope can leave the signing host.

```sh
python -m tools.release.desktop_updates.sign \
  --payload "$RELEASE_DIR/request.json" \
  --package "$RELEASE_DIR/boohtacord_desktop-1.0.62-stable-full.nupkg" \
  --public-key clients/flutter/assets/updates/publisher.pub \
  --private-key "$OWNER_KEY_PATH" --output "$RELEASE_DIR/envelope.json"
```

4. Dispatch **Promote Windows client update** on master with `release_tag`,
   the fresh `expected_catalog_revision` and the compact public JSON object
   for `install_artifact`. The protected job checks the exact NUPKG against
   release metadata, checksums, signed bytes, expiry and embedded publisher
   root. Missing or invalid signatures stop publication. The older link action
   stays in the target for legacy clients. Revision 50 can become 51 for r77
   by adding only the envelope. Repeating the identical signed promotion at
   the current revision leaves it unchanged.
5. Require fresh CI on the exact candidate and review the catalog PR before
   merge. Obtain separate rollout authorization. The read-only Windows
   promotion workflow matches the deployment, reviewed target, signed package
   and public selector. Confirm the installed N−1 client shows background
   progress, remains usable, and installs only after restart consent. Verify
   the running version, workspace restoration, refusal and failure handling.
   Catalog readback alone cannot establish installed-client acceptance.

## Shared desktop packaging

Create a payload following `contracts/desktop-update-artifact.schema.json`, using
only the exact newly built package identity. Run
`python -m tools.release.desktop_updates.sign --help` for signing arguments.
Use OpenSSL 3 with Ed25519 support. The signer fills size/SHA-256 and the Sparkle
archive signature; it signs the exact metadata bytes with a domain separator.
The private key is never shipped to a self-hosted deployment.

Publish the immutable package asset before promotion. Obtain the real GitHub
release JSON including its uploaded asset digest. Run
`python -m tools.release.desktop_updates.promote --help` for the separate macOS compare-and-
swap catalog candidate. Promotion authenticates metadata and the local package,
requires the exact published tag/URL/size/SHA-256, and rejects draft/prerelease or
unverifiable assets. Keep independent Windows/macOS selectors; a universal Mac
archive may support both arm64 and x64, promoted separately. Never choose
`releases/latest` as an installer source. Deploy backend support before serving
the new optional envelope. Legacy actions remain in the target for older clients.

Download, verification, extraction and baseline retention happen before Ready.
No installer or recovery process starts on Download, Later, focus or a timer.
Restart explicitly confirms interrupted calls/shares/uploads, flushes encrypted
origin/account-scoped state, and bounds media/WS shutdown. Only then does the
native installer run. Sparkle receives the one selected local archive through a
random-path loopback feed and verifies its EdDSA signature again; Velopack receives
a one-item local feed with automatic startup application disabled.

The compiled recovery monitor runs outside replaced binaries, waits for the
specific old process to exit, and accepts a transaction/build/release bootstrap
receipt from the actual new client. It registers a one-shot user recovery job
only during consented apply. Server availability is not the bootstrap condition.
A failed bootstrap attempts the immediately previous local version once. It
never force-kills a still-running client or overwrites an unrelated installation;
permission/locking failures preserve the baseline and report manual recovery.
Workspace data and secure-session storage remain outside binary directories.
Sends/uploads are never replayed and voice/screens are never secretly resumed.

Acceptance is tracked in
`evidence/release/issue-337-desktop-updates-2026-10-14.md`. Both genuine installed
N → N+1 and rollback scenarios must pass before #337 is closed or the production
catalog is promoted. Compilation/unit tests alone do not meet that gate.
