# #835 — Distinguish automatic AFK arrival in the existing flow history

Base `c7e4d438e2a5ddfc1c32624b8a24d8808f4ab988`. The accepted AFK
move already reached the client and reused `voice.join`. The server
`boohtacord_voice_afk_transitions_total` measures committed lease revocation,
while the generic join terminal could not identify automatic AFK arrival.

Web and Flutter now set optional `app.voice.join.trigger=afk_move` only on
`voice.join` terminals initiated by the accepted AFK notification. A retry
keeps the same cause and its original attempt ordinal. Ordinary listener
joins are untagged. Success, failure and cancellation retain their existing
flow outcomes; the new field conveys the trigger. Relay v1 already dropped
unknown optional fields. The original implementation accepted the new
client span and omitted the unknown attribute in the focused RED test. The
updated relay retains the bounded value, rejects invalid values or unrelated
flows, and accepts legacy terminals without this attribute. The existing
Traces panels 41, 43, 48 and 50 select the field; panel 68 remains the global
lease-revocation counter with an explicit reference to the scoped history.

## Verification

- Web: two focused regressions reproduced the missing marker and forwarding;
  27 focused admission, PTT, attempt ownership and retry tests PASS; TypeScript
  checking PASS. The ordinary listener and retry behavior remain covered.
- Flutter: the native SDK serialized actual successful ordinary and AFK
  listener terminals and an AFK failure using a controlled Room and native
  method-channel fixture. The 16 focused admission/attempt tests PASS.
- Go relay and shared privacy fixtures PASS; dashboard and signal-catalog
  verifiers 34 tests PASS, with the original 316 signals preserved.
- Actual owned Chromium pair: one member stayed active in Source Lab, the
  idle member reached AFK Lab on a new connected LiveKit peer. PostgreSQL
  confirmed a single destination lease and the source lease revocation and
  cleanup before notification. Grafana read the exact destination HTTP 201
  child and the successful `voice.join` terminal with `afk_move` in Tempo.
  The actual rendered query of existing panel 41 returned that same trace
  with the trigger and success columns. No active user account was used.
- Original source dock capture is readable with two participants and muted
  microphone; AFK dock is readable with one participant and the disabled
  microphone control. These are isolated Web captures, and device speech
  and current production publication remain unverified.

The runtime used the stable worktree fingerprint
`73ec7be26e2019e8272d176d395bec2893ad73d90dd8fe542289bf676c23beca`.
Receipt SHA-256 `5845eae133d387ff8ffa68ec13136dfa8b4cab498cbb286f3300820640e451b8`; log SHA-256 `5e3a00429f674b68e3b8c159aadb6e9b2f29c90b413128ecf0477dbd5170ac93`.
Capture SHA-256: source `eef734dc82797076a5e0f2498561c40c083008962541aa373421cd770ff0983d` and AFK
`7c6c03ef3e14ab5282d7fa1a56cf142d3ca7909e66edd9a58c281af39c067e86`. All four owner-scoped Docker counts were
zero after cleanup. The subsequent candidate changes are test-only import
cleanup and relay-test relocation, source hash evidence and this receipt; no product or runtime
harness files changed after the observed run.

Native installed-device and current production acceptance remain open. The
owner's physical and extended testing limit is respected by the scoped
isolated browser and native SDK regression. The aggregate product release
acceptance and all remaining #835 criteria stay open.
