# #835 — Rule availability in the remote monitor

## Baseline and source correction

On 2026-12-17 the existing production Grafana 13.0.2 returned zero rule
groups through both observed Prometheus rule APIs and zero Grafana-managed
rules. The four private scrape series observed were up. This establishes
the readback at those surfaces, leaving other alert evaluators unknown.
The source-bound API trace version was
`ce3e817d7f440718537bfd78f89d2bba6d4a91a2`; this is an earlier deployment.
The sanitized alert readback receipt SHA-256 is
`397de9bef913b4fd03f13619aeb84a04745909ef84af16e43801b663042ce22a`.

At master `23c5682607e7e47f7bf010ccc947205863203894`, the remote monitor
Compose override removed every rule mount, and its Prometheus configuration
had no rule files. The focused regression reproduced both missing rule
declarations and absent mounts. The remote profile now mounts the existing
`guild-lifecycle-alerts.yaml` and `media-qoe-alerts.yaml` read-only and loads
both groups. Their referenced metric families are catalogued as OTLP exports
available through the existing Collector scrape. Other rule groups contain
private scrape dependencies and are outside this remote-profile change.
The existing expressions, thresholds, scrape endpoints and loopback network
boundary are preserved. No Alertmanager configuration is introduced.

## Actual disposable remote monitor

The real Compose merge of the base and candidate remote override ran
Collector, Tempo and pinned Prometheus `3.11.2`. Only the local port
assignments and owner labels were overridden for isolation. All four expected
scrape jobs were up. Prometheus `/api/v1/rules` returned exactly the six
declared rules, all evaluated with health `ok`.

A synthetic cumulative failed guild settings counter sent over the actual
OTLP HTTP endpoint was stored by Prometheus. After observing the zero
baseline and a positive increment, the stored per-second failure rate was
positive (`0.0067837`). The guild settings alert transitioned to `pending`.
The separate successful registration counter left the registration failure
rule inactive. The four Media QoE rules evaluated inactive in the absence of
media observations. The short runtime test verifies wiring and pending
evaluation, with no production alert or external notification sent.

Pinned promtool virtual-time tests passed for Media QoE alert and diagnostic
fixtures and both guild alerts. Sustained failure fired after the configured
interval, early evaluation did not fire, and healthy/skipped or foreign-service
metrics did not fire the guild rules. Focused delivery and dashboard tests
passed (14 tests), including OTLP source eligibility, exact Compose mounts,
private scrape topology and the existing Media QoE rule references.

## Receipts

- Actual runtime receipt SHA-256 `27f107f9b061747628d4e868d78f7d6d7086483b15a21b5cf6fb2c145b844e08`.
- Worktree fingerprint stable `5fb17ebea286f15c5dfabcdda02c24dc1f6cb5de11865b0037f63a1732df1698`.
- Source `compose.remote.yaml` SHA-256 `5cce463ce210f1abea925e3cd3fb8435b6848794d779f6feaf820ae54eb94366`;
  `prometheus.remote.yaml` SHA-256 `6a57af970c5b3b7a868b0016d136f99e65e804363882e871b1d762bf3095e361`.
- Original, unchanged rules `guild-lifecycle-alerts.yaml` SHA-256 `3092d44997162a59fc732b14ec9b8ba5ebd81e5384af6eb5f72f7fffe4b31ffe`;
  `media-qoe-alerts.yaml` SHA-256 `dbe19b38b004b18e7a91616365370ec057085a02809b3d7ae008222713e9180c`.
- Focused promtool log SHA-256 `f665f3ab55f026c4c83c9306fa7ad02230c130632f8b41176d831af45d876846`.
- All four owner-scoped Docker counts were zero after teardown.

Production rule publication and readback, actual alert firing and notification
delivery, device correlation, and the remaining #835 historical audit remain
open. The local synthetic metric represents a controlled rule input and does
not establish a new user-facing failure or hardware result.
