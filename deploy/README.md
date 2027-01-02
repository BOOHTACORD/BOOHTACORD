# Deployment configuration

`compose.yaml` is the production entrypoint. It includes operator commands and
LiveKit configuration and contains no build instructions. `compose.dev.yaml`
adds the API/web source build for development. The root Compose file forwards
to this configuration during migration.

For a new private network, copy the settings from `.env.example` into the
host environment before the first start. Docker assigns dynamic addresses
from `PRIVATE_NETWORK_IP_RANGE` (`172.30.254.128/25`). Caddy keeps the fixed
`PRIVATE_PROXY_IP` (`172.30.254.2`). The API trusts forwarded addresses from
that host alone via `TRUSTED_PROXY_CIDRS=172.30.254.2/32`. If you change
`PRIVATE_NETWORK_SUBNET`, keep the automatic pool inside the subnet, Caddy
inside the subnet but outside the pool, and the trusted /32 equal to Caddy.
Keep the API port private.

For an existing deployment, preserve the current IP allocation. Check
`docker network inspect voice-platform_private --format '{{json .IPAM.Config}}'`
and compare the proxy's private IP with the API's trusted /32. If the
network has no IP range, leave `PRIVATE_NETWORK_IP_RANGE` unset or empty.
The signed installer copies the host environment. Adding a pool to a live
network can force network replacement. If an address is already in use,
stop the rollout and reconcile the settings in a maintenance window.
Network recovery copies the active IPv4 pool into both environment files
and clears a stale pool if Docker reports none.

From the repository root, validate without contacting a Docker daemon:

```sh
docker compose --env-file .env.example -f deploy/compose.yaml --profile operator config --quiet
python3 -m tools.verify.compose_layout.check
```

Build a development installation with a privately provisioned `.env`:

```sh
docker compose --env-file .env -f deploy/compose.yaml -f deploy/compose.dev.yaml up --build -d
```

Production uses `python3 -m tools.release.install.run` with a signed release
bundle. The installer selects the retained release's exact Compose file and
passes its environment file explicitly, independently of the working directory.
It imports verified images and never invokes the development overlay.

After installation, the separate [production smoke journey](../tools/qa/production_smoke/README.md)
checks the installed source, login and voice connection. Production release jobs
require approval in the GitHub `production` environment. A failed smoke job
does not automatically roll back the installed release.

The project is still `voice-platform`. Services, operator commands, migration
dependencies, published ports and networks retain their identities. Existing
`postgres-data`, `attachments-data`, `caddy-data`, and `caddy-config` volumes
are reused. Configuration files moved to `caddy/` and `livekit/`; migrations
remain embedded in the Go application. Observability infrastructure is separate.

Client update policy is mounted read-only from `client-updates/catalog.json`.
Validate it before a rollout with `python3 -m tools.release.client_updates.catalog
validate --path deploy/client-updates/catalog.json`. Native selectors stay
`unconfigured` until the matching GitHub release URL is live.

## Recovery after a crash or host restart

Docker Engine owns process recovery. Enable its normal boot service on the
host and verify it with `systemctl is-enabled docker` and `systemctl is-active docker`.
Do not install a second supervisor or a boot-time Compose job. Check the
running containers' `HostConfig.RestartPolicy.Name` after a signed rollout.
PostgreSQL, Redis, LiveKit, Egress, API, Web, Caddy and the optional join sound
processor use `unless-stopped`. An intentional stop persists until an operator
starts that service. Migrations, storage initialization and operator commands
are one-shot operations. Never replay them as a recovery loop.

Docker restarts existing containers without a Compose readiness sequence.
A process that stays alive but unhealthy needs operator diagnosis. Check in
this order, every five seconds for up to three minutes from the incident
or Docker startup. This escalation threshold is an operating default, not
a measured recovery guarantee.

1. Inspect the signed project's container state, restart counts and storage.
   Wait for PostgreSQL and Redis health checks to pass. Delayed dependencies
   can cause API or LiveKit exits during startup.
2. Check LiveKit and Egress. From the trusted installer environment, run
   `python3 -c "from tools.release.install.docker import docker; from tools.release.install.continuity.plan import endpoint; endpoint(docker).rooms()"`
   to verify private SFU reachability without printing room data.
3. Check API, Web, join sound processor when present, and proxy. Verify HTTPS
   `/api/v1/health` and `/` on the configured host, then verify the approved
   login and voice smoke journey before reporting recovery.
4. Escalate immediately on a persistent restart loop or after the budget
   expires. Check disk reserve, network aliases, dependency health and
   sanitized errors. Preserve intentional stops. Use the signed installer
   for configuration repair after checking voice occupancy. Do not restart
   an active SFU as a diagnostic step.

`python3 -m unittest tools.verify.compose_layout.test_restart` uses resolved
Compose settings with synthetic exits, host startup, health delays and manual
stops. A dedicated host reboot and individual process faults still require
separate runtime evidence before claiming measured recovery.

## Refused maintenance and incomplete worker retirement

Exit 76 at `rollout_after_maintenance_requested` means the installer could
not acquire admission with `maintenance-admission --enable --if-open`.
Leave the restriction in place. Check its owner and the admission row
before scheduling another attempt. The operator's existing `--enable`
and `--disable` commands remain available for intentional maintenance.
Older retained launchers may lack the conditional acquisition check.

If the API and Web have switched to a two-component release but a join sound
processor is still active, the installer refuses to report success. Compare
the container's Compose project, service and one-off labels, image reference
and resolved image ID against the previous signed manifest. Escalate any
mismatch or replacement. Do not remove orphans as a group. After the owner
has reconciled the worker, rerun the signed installer and fresh readback.
Matching API and Web revisions alone cannot prove that the processor stopped.

For voice continuity, check the failure phase, affected session count and
`switch_status` before retrying. A completed switch can still lose a session.
Only a fresh, matching authenticated leave from a supported client counts
as a voluntary exit. Older clients, cleanup and SFU disconnect reasons alone
cannot establish intent. If observation fails, inspect private RoomService
and database availability without exporting room or participant identifiers.
