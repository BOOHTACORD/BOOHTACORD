# Supplemental Linux service counters for #665

Use only with the disposable voice diagnostic, on the **same Linux host and boot**.
This is optional on systems without host access to cgroup v2 and procfs.
The four services must have individual network namespaces and the same local QA
owner and network. Container identities are checked against cgroups before reading.
No process names, descriptor targets, socket addresses or message contents are emitted.

1. Run `python -B -m tools.load.voice_deployment.run --source "$clean_app" --actors 100 --with-reconnect`.
   Save the final JSON line of that run as `report.json`. Keep the progress log separate.
2. Use **only** the unique `qa-client-<16 hex digits>` from the generated API
   image name in that run. After the first joined actor, in a second terminal run
   `python -B -m tools.load.voice_deployment.pressure.observe --owner "$owner" --seconds 1800 > pressure.jsonl`.
   The companion samples every three seconds until a service exits or its deadline.
   It does not create, change or remove services.
3. After the two processes finish, run
   `python -B -m tools.load.voice_deployment.pressure.summary report.json pressure.jsonl`.
   Keep the source hashes and observation file with that run. The summary checks
   API, SFU and DB image references and requires at least three whole snapshots
   within the monotonic media interval. Matching images alone cannot identify
   a run. Do not mix observation files from different runs or boots.

Each interval includes four sequential service reads. Deltas span the first
and last complete snapshots. CPU and throttling are cgroup microseconds.
Bytes and drops exclude loopback. Peak FD and resident memory sum all live
processes in each service, potentially counting shared pages multiple times.
Queue gauges sum the Linux per-socket tx_queue and rx_queue fields for IPv4
and IPv6 separately by protocol, excluding TCP listen backlogs. The UDP drop
gauge covers sockets still open at each read. These samples can miss short
spikes and socket closures. Egress here is the screen-preview worker, normally
idle in a voice-only scenario. No threshold or acceptance decision is inferred.
