# ADR-033: Repository-contained current requirements authority

Requirements-Status: partially-superseded
Status: accepted for #873; source-precedence prefix replaced by ADR-034 on 2026-12-02; other decisions remain accepted.
Date: 2026-11-30.

## Partial replacement — 2026-12-02

[ADR-034](ADR-034-project-manifest-authority.md) places
[PROJECT_MANIFEST.md](../../PROJECT_MANIFEST.md) above this requirements packet.
Only the highest source-precedence level is replaced. The original decision
below is retained as history; repository-contained requirements, narrow scope
replacements, provenance, stable IDs and all acceptance limits remain in force
under the manifesto. No runtime gate is promoted by this change.

## Decision

Use [current requirements](../requirements/current.md) as the portable entrypoint:
the unchanged original brief plus explicitly accepted amendments. Preserve its
historical SHA/39 REQ IDs and SPEC's CAP-1…CAP-10. Priority is current requirements
and accepted changes → applicable accepted ADR → machine contract in its domain
→ implementation/evidence. Schema disagreement requires coordinated correction.
Proposed decisions and code alone cannot approve product scope.

## Narrow replacements

- Partially supersedes [ADR-006](ADR-006-android-client.md)'s original global
  iOS/push exclusion: owner-requested iOS development/install is recorded in
  [iOS status](../clients/ios/README.md), while addressed notifications use
  [ADR-030](ADR-030-addressed-background-notifications.md). Android's session,
  ACL, FGS and no-recording constraints remain; no public iOS release is asserted.
- Partially supersedes [ADR-014](ADR-014-client-rnnoise.md)'s v0.1-only/no-DFN
  limitation and supersedes the proposal-only status of
  [ADR-032 native DeepFilter](ADR-032-native-deepfilter-processing.md) for the
  accepted ordinary Web/Windows RNNoise v0.2 / DeepFilterNet3 / Auto delivery
  in [#687](https://github.com/BOOHTACORD/BOOHTACORD/issues/687).
  Existing sender-only processing, AEC/AGC independence, stale-frame/mute fences,
  fallback, bounded worker requirements and Apple limitations remain. This
  records the accepted delivered scope, not completion of acoustic/soak DoD.
- The original REQ-VOICE-03 and accepted #648 require same-intent recovery after
  SDK exhaustion. Replace the obsolete manual-only architecture description;
  normal admission/ACL, fresh JWT, no transfer and terminal-stop rules remain.
- Record the already approved [Windows #849](https://github.com/BOOHTACORD/BOOHTACORD/issues/849)
  local microphone-source recording exception. Its strict mute/PTT, scope,
  lifecycle, metadata/storage and WREC acceptance remain binding. No recording
  capability is granted to Web/macOS/Android/iOS or server infrastructure.

## Provenance and enforcement

[Manifest](../requirements/manifest.json) binds revision, source paths and explicit
replacement edges/statuses. `accepted` concerns a decision's stated boundary,
not its runtime/physical result. The original index stays byte-for-byte intact.
The optional legacy path verifies additional provenance only; missing mandatory
repo text, unresolved normative references and active replaced/proposed decisions
fail closed. ID coverage is reported separately from semantic approval.

Historical sources/evidence retain their date, status and scope. Physical,
release and production gates (#648/#689/#785/#835, #687 and #849) do not become
PASS through this migration. No runtime, API, network or deployment change.
