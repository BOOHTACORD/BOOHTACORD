# Screen-share load matrix v1

`profiles-v1.json` is the versioned SS-18 scenario catalog. Compile a deterministic
room and selected-subscription plan without opening sockets:

```powershell
python -m tools.load.screen_share_matrix.planner --profile L04
```

The output deliberately remains `NOT_RUN`. It is a topology/phase manifest, not
a media generator or a capacity result. The dedicated SFU smoke covers one publisher with one or three viewers.
The local probes below exercise larger topologies with synthetic media. The
generator resource budget still requires independent measurement.
Do not turn generated canvas traffic, API load, `getSettings()`, or local frames into
claims about SFU capacity or physical capture/decode/presentation. `generator`,
`sfu`, `physical_decode`, `voice`, and overall outcome are separate evidence gates.

Before connecting this matrix to a dedicated isolated deployment, provide a bounded
scalable LiveKit-client generator, per-generator CPU/network sampling, SFU resource
metrics, paired physical sender/viewer control from #173, approved #157 budgets,
and teardown/stop controls. Run no media matrix against production. L09 keeps sender
uplink and one receiver downlink impairments separate; L10 runs a two-hour soak. See the [local L10 record](../../../evidence/screen-share/issue-665-local-soak-2026-12-11.md).

## Isolated L01–L05 probe

With the locked Web dependencies, Playwright Chromium and a local Linux Docker daemon,
run this from the repository root:

```powershell
python -m tools.load.screen_share_matrix.probe_l01 [--profile L01|L02|L03|L04|L05] [--steady-seconds N | --profile-phases]
```

The probe compiles the selected profile with the existing planner and starts a
pinned loopback LiveKit fixture. L01 is the default with ten actors, four
publishers and ten directed subscriptions. L02 has ten publishers and ten exact
ring subscriptions. L03 uses twenty actors, four publishers and forty directed
subscriptions. Each L03 viewer receives two distinct assigned sources, and the
probe measures both video elements independently. L04 uses twenty actors, ten
publishers and twenty directed single-receiver edges, with every member,
publishers included, subscribing exactly once. L05 uses twenty actors with all
twenty publishing and twenty exact non-self ring subscriptions. Before
connecting, the browser validates the selected plan ID, exact per-profile
counts, one edge per member, non-self edges, publisher membership, and the
adjacent ring for L05.

The selected profile reaches Playwright as `SCREEN_MATRIX_PROFILE` after
inherited mode and profile variables are cleared. The browser validates the
selected plan before connecting. Each run stores the source fingerprint, plan,
Playwright results and receipt under `.out/screen-matrix-<profile>/<id>/`. The
fixture is removed after the run.

`--steady-seconds N` (integer 10..600) opts into a local steady measurement window after
the correctness checks, keeping all assigned edges and every planned sender active for the
whole interval. Per-actor snapshots (per edge and sender for L03) are captured roughly every five seconds using a
monotonic clock and an absolute elapsed deadline, with a final sample and no concurrent
in-flight samples; the test timeout extends only by the requested window plus the
existing bounded setup margin. Each sample stores only numeric elapsed time,
connection/discovery/subscription/identity/source booleans, cumulative
encoded/decoded/presented counters, and WebRTC RTP bytes/loss/jitter/RTT where the
scoped stats expose them (unknowns stay `null`; no ICE addresses, AV frames, packet
contents, URLs, or user identities). Individual output deltas and explicit read status
are checked: connection, identity, or source loss or lack of frame progression over the
whole window fails the run, and no acceptable FPS or SLO thresholds are invented. The
existing sanitized correctness receipt is retained and a separate JSON attachment
carries the measured sample window and outcome. This is a local steady window only:
formal warmup/ramp/cooldown, the declared repetition campaigns, voice, and physical/SLO
gates remain separate and unproven, and host CPU/RSS and SFU resource sampling stay with
the independent orchestrator.

`--profile-phases` (mutually exclusive with `--steady-seconds`) runs exactly one local
repetition of the compiled plan's phase windows, taking the durations from the plan's
`phases_seconds.warmup/ramp/steady/cooldown` (30/60/600/30) and treating the plan's
`repeats` value (3 for L01, L04 and L05, 1 for L02 and L03) as a declaration only: one fresh fixture and room
per invocation. All actors are connected and idle at the beginning and end of
the 30-second warmup. During the 60-second ramp, L01 and L03 start four publishers at
0, 15, 30 and 45 seconds. L02 and L04 start ten publishers at six-second intervals, and L05 starts twenty publishers at three-second intervals.
Viewers subscribe to each assigned source when that source appears. At the end of ramp,
every publisher must encode frames and every viewer must decode and present frames. The existing five-second sampler and
its exact correctness analysis then cover the full 600s steady window. At cooldown start
every actor's media and connection is stopped and the disconnected actor state is sampled
through the full 30s window; unconditional cleanup stays in `finally`. The JSON attachment
records measured phase durations, per-source start times, viewer counts, and observed
timestamps, and any failed phase check fails the run after the attachments are emitted.
The Playwright timeout covers the four phase durations plus the existing bounded setup
margin. The receipt stays truthful that this is one local synthetic-canvas repetition: the
remaining declared repetitions, real devices, voice, and SLO outcomes stay unproven.

See [L06–L10 probes](multi-room-and-soak.md) for multi-room tests, churn, network impairment and the two-hour soak.
