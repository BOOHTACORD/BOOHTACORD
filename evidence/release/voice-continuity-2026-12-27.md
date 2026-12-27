# Active voice during a signed application upgrade

Tested locally on 2026-12-27 with the changes in this review on
`c0e8ebcceb4e4cf6fa386d2afe05c695df4fabc6`. No production rollout was run.

## Reproduction on a Linux Docker host

Use Python 3.12, Docker Compose, the locked web dependencies and Playwright
Chromium. The host must be able to reach its own Docker bridges. The fixture
uses a random Compose project, disposable credentials and no published ports.

- `python -m tools.release.rollout.voice_continuity.run` passed. Two Chromium
  contexts exchanged synthetic microphone tracks through LiveKit 1.13.7 with
  signaling through Caddy 2.10.0. Both receivers advanced in packet count and
  audio energy in all 15 half-second checks. All 19 SFU observations retained
  both active participant SIDs. Both application containers changed identity.
  The proxy and SFU kept their original identities.
- `python -m tools.release.rollout.voice_continuity.run --interrupt` stopped
  only the fixture SFU and failed as expected with `Voice continuity check failed`.
- The local release installer, rollout, delivery and rollback suite passed
  221 tests. The shell rollout suite passed, including failure cleanup.
- The fixture uses replaceable application stand-ins. It exercises the real
  Compose switch and RoomService observer. It does not reproduce the entire
  signed installation, a physical audio path or native clients.

## Operator interpretation

For an approved server upgrade with matching signed migration inventories and
infrastructure, the installer keeps the live SFU, proxy, Redis, Egress and
PostgreSQL. Catalog-only changes can qualify after archive verification.
The existing single-writer rule remains in effect. During API replacement the
application WebSocket may reconnect and new requests may briefly fail.

Inspect `rollout.voice` in the installation readback. PASS requires retained
active room and participant SIDs throughout sampled observations. IDLE means
no active session was observed. Neither outcome certifies audible media in
production. The local browser test independently checks synthetic audio.
A voluntary departure during observation also fails this conservative check.
Inspect the running source before recovery, since a failure can occur after
the switch. There is no automatic retry via the disruptive installation path.

An upgrade requiring maintenance must wait for an empty voice service. Check
again after approval if users joined while the release was waiting. Changed
infrastructure bindings or credentials can require operator reconciliation.
Keep retained configuration files mounted by running containers. The existing
post-install browser smoke and separate compatible rollback rehearsal still apply.
