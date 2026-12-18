# Issue #835 screen QoE source verification — 2026-12-18

**PASS — isolated synthetic-report delivery and dashboard query.**

Base commit `6de092f9dd96fe2047e7a78d79db176e194d4305`; tested candidate
source tree `4e98ea6cfda87968eb9def89632ed8d7284034a1`, before adding this evidence.
The staged source tree was identical before and after the runtime check.

## Measurement

A Linux Go test binary using the real `ConfigureClientScreenRoutes` entry point,
HTTP report handler, private `/metrics` recorder and OTLP metric exporter ran
with a synthetic session principal and optional lease omitted. The isolated
Docker network used the repository Collector configuration and pinned images:

- Collector 0.161.0, digest `sha256:b6d2b9a85b1029d05b5ad913150c1f014eed4ae99be81a1813ca5ade4a191913`.
- Prometheus 3.11.2, digest `sha256:5550dc63da361dc30f6fe02ac0e4dfc736ededfef3c8d12a634db04a67824d78`.

Both scrape targets were healthy and both report populations absent at baseline.
Four accepted measurements (two fresh, one stale, one legacy), a rejected
measurement and one connection-only report were exercised. Prometheus read-back
confirmed all 14 private metric families. The table uses the common prefix
`voice_platform_client_screen_`.

| Private family or histogram count | Observed value |
| --- | ---: |
| `reports_total` | 4 |
| `quality_total` | 3 |
| `adaptation_total` | 3 |
| `collection_state_total` | 3 |
| `fps_count` | 6 |
| `bitrate_kbps_count` | 3 |
| `rtt_ms_count` | 3 |
| `jitter_ms_count` | 3 |
| `packet_loss_percent_count` | 3 |
| `packet_loss_window_ms_count` | 3 |
| `dropped_frames_count` | 3 |
| `sample_age_ms_count` | 3 |
| `target_shortfall_percent_count` | 6 |
| `last_report_timestamp_seconds` | 2 populated series |

Private RTT had count 3, sum 179 ms; drops had count 3, sum 20 frames.
OTLP reported fresh/stale/legacy counts 2/1/1; its RTT count was 2, sum 84 ms,
and drops count 2, sum 8 frames. No rejected or connection-only report fed these
measurement counters. Runtime labels were bounded, including the synthetic
exported job and instance labels. The actual panel 12 PromQL evaluated against
stored OTLP histograms gave p95 estimate 4.8 for two samples of four frames.
The title now describes reported dropped frames per sample. Web and Flutter
compute dropped-frame deltas between comparable receiver samples.

## Verification and scope

- Go: client-screen API, aggregate, private HTTP metrics and application route
  packages passed. The handler test covers accepted/stale/rejected populations.
- Python: 26 tests passed, including consumer review and dashboard semantics.
- Web: 9 tests passed (receiver diagnostics and report generation); Flutter:
  15 tests passed (receiver diagnostics and measurement fields). Both used the
  unchanged client source at the base commit.
- The 14 private entries now link to an operational consumer runbook. The
  shipped API scrape route uses OTLP via the Collector. The private route was
  deliberately scraped in the isolated fixture for this comparison.
- No Grafana render, physical screen sharing, microphone/hearing, production
  storage or production deployment is attested by this record. Other #835
  signals and issue criteria remain open.

The local ignored packet is `.out/issue835-screen-qoe-source-audit/`.
`runtime.json` SHA-256 `cc21359cb0ce9f6e7a10f696b78f3e9bd4f2d7d275466a490218c2342adec0e0`;
`fixture.go` SHA-256 `9d54e4c4057a700ad22a9b504c05bfcf876b96d3b17ecc41adb5afc5727dd2d5`;
fixture binary SHA-256 `4f945238344a31108f6de3b89a6ccc431c8035c5eaf39e6999013ce84dbfe5fd`.
Two preliminary harness failures remain preserved: a missing synthetic
`stats_source` and an assertion missing the known exporter collision labels.
The corrected run passed with zero owned containers and networks remaining.
