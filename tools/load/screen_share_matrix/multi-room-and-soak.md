# Multi-room, network and soak probes

## Isolated L06/L07 two-room probe

The same probe entry point runs the two thirty-actor profiles across two distinct fresh rooms on
one disposable SFU:

```powershell
python -m tools.load.screen_share_matrix.probe_l01 --profile L06 --profile-phases
python -m tools.load.screen_share_matrix.probe_l01 --profile L07 --profile-phases
```

L06 uses two rooms of fifteen with five publishers each; L07 uses two rooms of fifteen with ten
publishers each and the catalog hot-audience routing of seven viewers on the room's first source,
with one self-edge fallback for the publisher that would otherwise subscribe to itself. Every room
member is a viewer of exactly one prescribed local source; no extra receiver edges are invented for
sources without viewers. The browser adapter keeps room membership from the compiled plan rooms
rather than member names, rejects self and cross-room edges and any plan drift before connecting,
and records the compiled per-source viewer histogram, the sources left without viewers, and the
catalog scenario name in the receipts. Each actor receives a token for its own fresh room, never a
shared room. Before playback, every actor's actual visible remote identities are compared in
native Chromium against its exact fourteen assigned room peers; only sanitized counts are attached
and no identity list leaves the fixture. L07's unassigned publishers still publish real synthetic
screens and their actual outbound-encoding counters are recorded for diagnosis; if one does not
encode without a subscriber, the encoding check fails with its counters retained and no claim of
every sender continuously encoding is made. Runs keep one fixture page per run, share the L01
stats sampler and phase runner for the timed 30/60/600/30 windows, clean up in `finally`, and
leave L01-L05 unchanged. The probe refuses to start while the pinned loopback ports are busy, so
a prior measurement's container must be removed first.

Campaign repeats, CPU and network budgets, physical devices, voice and SLOs require
separate evidence.

## L08 viewer churn and source switching

```powershell
python -m tools.load.screen_share_matrix.probe_l01 --profile L08 --profile-phases
```

Ten publishers and ten viewer-only actors start in one disposable room. During
ramp the viewer-only actors leave, the remaining membership is verified, and
all ten viewers reconnect and present fresh frames. During the 600-second
steady window each of the twenty participants confirms 100 source changes,
or 50 A→B→A round trips. The browser checks that the old subscription is
gone before selecting a distinct source and advancing both decode and
presentation counters. The receipt records phase times, membership counts and
individual anonymous transition events. All actor media closes at cooldown.

## Isolated L09 network impairment

```powershell
python -m tools.load.screen_share_matrix.probe_l09
```

The command runs three repetitions in separate private Linux Docker bridges. It builds
Chromium and the traffic-control helper from pinned base images and the checked-in Web
lockfile. No test ports are published on the host. Media uses direct ICE/UDP between
Chromium and LiveKit. A separate loopback origin in each browser namespace carries
only application HTTP and LiveKit signaling.

Each repetition validates the 20-member room and ten designated screen publishers.
After the warmup and ramp, the steady phase includes a healthy baseline and twelve
separate trial and recovery pairs. The compiled plan enables each bandwidth, burst loss
and RTT/jitter setting in the selected sender or receiver namespace. An ongoing
synthetic microphone provides counters for decoded audio energy and RTP on the same
isolated room. The run verifies recovery of the impaired path from measured statistics.

The plan, browser measurements, Docker observations and cleanup receipt are written
under `.out/screen-matrix-l09/`. Use `--repeats 1` for one diagnostic repetition. Report
all requested repetitions with their measured windows for local L09 acceptance. Real
hardware, production capacity and release SLOs require separate evidence.

## Isolated L10 soak

Run `python -m tools.load.screen_share_matrix.probe_l10 --plan` to check the schedule without starting services.
Use `--diagnostic` for the short local rehearsal. Omit both flags for the full 20-participant run, including
600 seconds of steady activity and a 7,200-second soak. Use a disposable local Docker environment with
the Web dependencies and Playwright Chromium already installed. Keep ports 4810, 4812, 4820 and 4880–4882 free.
The runner builds the Web client and checks reconnect and preview failure during ongoing media.

The default CPU limit is two cores per container. Set `--egress-cpus N` to
apply a declared quota to the disposable preview worker alone. For example,
`python -m tools.load.screen_share_matrix.probe_l10 --plan --egress-cpus 6`
prints the requested budget without starting services. A real run rejects a
quota above the Docker engine CPU count and checks the worker's actual CPU and
2 GiB memory limits before provisioning. Review `egressCpusRequested`,
`engineCpus` and `egressLimits` in the receipt alongside application and worker
errors. An HTTP 201 only acknowledges generation startup. Confirm authenticated
JPEG reads with a positive revision before attributing a preview outage.
A higher limit in a diagnostic run is not an approved ten-publisher budget.

Keep the original run directory under `.out/screen-matrix-l10/`. Check the phase and fault events, all
media windows, the final empty roster, source stability, and removal of owned resources. Review every
row of `resources.jsonl` against the seven expected services. The sampler uses a single additional
Docker stats request only after a timeout. The new observation records the failed attempt and its
elapsed time in `retryAfter` and `retryDelaySeconds`. Missing or corrupt readings fail the sample.
No earlier reading is carried forward. Report retries and measurement gaps in the acceptance record.

A short diagnostic cannot satisfy the soak requirement. Local synthetic media does not establish
production capacity, hardware capture quality or the release decision.
