# Issue #835 — server-managed preview capture outcomes

- Date 2026-12-17. Base `0dc7752984fb45eeb43392b2fe8408a091006523`.
- Runtime source tree `5f566ea7230d2fbc975da17d042359a7dc3f9791`; stable worktree projection `449b18d66f138a85dc9c89e3304d01d68842cb62ee6093f6432597098adb274c`. The runtime used the tested staged source tree as its API version. The final candidate also adds this evidence record, the two new source paths to the existing Egress product-map component and the generated product-map projection.
- Scope: T-079 server-side capture polling, bounded operational metrics and the Media QoE dashboard. The capture cadence, private JPEG access, lease lifecycle, heartbeat and hint behavior are preserved.

## Results

| Check | Result |
|---|---|
| Regression test on base, before instrumentation | FAIL: no counter or histogram observations for any of seven exercised outcomes |
| Focused screen-preview Go packages | PASS (service, API, LiveKit, memory, PostgreSQL) |
| Manual SDK reader | PASS: one counter and histogram entry per published, unchanged, no_update, invalid_frame, capture_unavailable, superseded and store_unavailable; outcome is the sole metric attribute |
| Source catalog and Media QoE dashboard checks | PASS, 318 catalog signals; PromQL fixtures preserve version separation and unknown for absent observations |
| Owned real-stack capture and storage | PASS for the synthetic Chromium publisher/receiver, Go API, PostgreSQL, LiveKit, pinned Egress, Collector, Prometheus and Grafana |

Two protected HTTP 200 JPEG responses carried revisions 1 and 2. The participant card decoded both, changed its image after 30,318 milliseconds and disappeared after stopping the share. The 1440 × 900 screenshot shows the refreshed synthetic thumbnail within the sender card, the connected receiver and the live badge. Its SHA-256 is `0616ecbb64996cd77c56223aa568a1207b10dd89fa69c46246b7344a793c9df9`.

Prometheus' stored counter and histogram counts both reported 2 published and 27 no_update observations with the same API instance and exact runtime version. The actual source Grafana queries for panels 29 and 30 returned positive published and no_update series for that version and instance. The published rate was 0.004176 operations/s and the published p95 was a 0.043736-second histogram estimate. The isolated window was short and provides no performance or capacity claim. Promtool also exercised the current dashboard expressions with distinct API versions.

The worker's expected no_update and unchanged outcomes are separate from processing failures. Superseded is a normal generation race. Published describes the stored new revision; protected delivery and decoded UI were separately witnessed in this scenario. The duration is server-side poll handling time. No active poll or absent stored observations remain unknown. Aggregate counts cannot establish the freshness of each individual preview in a mixed population.

The local scenario used a synthetic display picker and isolated fixtures. Physical capture, audio, installed native clients, sustained load, deliberately injected end-to-end failure observations and current production deployment/delivery remain NOT_RUN for this change. Failure classification was exercised at the SDK producer in focused tests. The owned runtime removed all its containers, network, volume and image.

The local sanitized result receipt has SHA-256 `60fbea2056ffa0cb27055108ae4ae550d20a01395c3e4f26097537b581ca6572`. No preview image, private identifiers, credentials or runtime logs are versioned.
