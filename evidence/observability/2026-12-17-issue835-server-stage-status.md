# #835 · Server stage status and voice admission denials

The local baseline was commit `3b9094fb8511f32c55c614095d022c2eef7d1524`
with unchanged backend sources from master `a2984b640aba30a49df836afe36de66d1274e86f`.
The shared flow-stage helper recorded every non-nil error as an OTel error,
including explicitly classified business denials and cancellations.

## Reproduction and correction

The original helper test failed for the expected rejection and cancellation
cases. The admission test also failed for an active administrative voice
restriction and a cancelled recovery intent. These two API results already
returned HTTP 409, but the stage classified them as a dependency failure.

Apply the bounded stage outcome before choosing the OTel status. Failed and
timeout outcomes preserve the error status and fixed description. Success,
rejected and cancelled outcomes leave the status unset. Voice restriction and
cancelled recovery intent are explicit server admission rejections with existing
bounded reasons, respectively permission_denied and superseded.

The candidate was exercised locally with the actual authenticated API,
PostgreSQL, LiveKit, Collector 0.161.0, Tempo 2.10.3 and Grafana 13.3.0.
Only synthetic principals and a disposable database were used. A temporary
database trigger failed one lease insert and was removed before cleanup.

| HTTP request | Code | Server stage | Baseline stage status | Candidate stage status |
|---|---:|---|---|---|
| Invalid credentials | 401 | rejected / permission_denied | Error | Unset |
| Unavailable voice channel | 409 | rejected / permission_denied | Error | Unset |
| Cancelled recovery intent | 409 | rejected / superseded | Unit regression | Unset |
| Administrator voice restriction | 409 | rejected / permission_denied | Unit regression | Unset |
| Failed lease database insert | 500 | failed / dependency | Error | Error |

Both baseline 4xx traces appeared in panels 51 and 62 of the existing
`boohtacord-traces` dashboard. All four candidate 4xx traces appeared only
in the HTTP denial results and were excluded from panels 51 and 64. The
controlled 500 remained in both server-error results and absent from denials.
These checks execute the actual repository TraceQL through the private
Grafana proxy. They inspect original stored spans by trace identity and
compare the outcome, reason and status. No sampled trace count is a rate.

## Source identity and checks

- Baseline receipt SHA-256 `2ed452f299038938938074f3286bc5e5a94cf74c76facd96de0d6cb54373f590`.
- Preliminary shared-helper-only receipt SHA-256
  `3f054ba9082706cc320f5ef5c6087078a1463aa51851c23c28acd9ad271f5f33`.
- Extended source-bound candidate receipt SHA-256
  `825fd97b66dc667d807a5f9a707f2b7dbb08e1afc20922f7caeb91ae43ab2cbf`.
  This pre-commit run used base `a2984b640aba30a49df836afe36de66d1274e86f`
  and worktree fingerprint `90661c69278dd97ca9c47f514e63bda3ea045577cec63d987631998f75ef18ce`.
- Normalized producer SHA-256 for `flow_stage/span.go` is
  `fe5733cd2945e954cd0c97efd99685568a29cc57afee8d1581573eb69863e846`;
  for `acquire_voice_lease/service.go` it is
  `13783e5f92636c7d81f9b1db834bc01b2f585bd4b01e2a7b23ba7f9b0c6db0ed`.
- Relevant Go service tests, API and repository tests, 71 catalog/dashboard
  contract tests, and source catalog generation/check passed. Source
  fingerprints were stable across the runs.
  Container, network, image and volume cleanup was verified for each local
  namespace.

Runtime receipts are retained privately in local QA output. Production
Grafana, deployed-version readback and native device acceptance remain open.
The existing public HTTP codes and lease behavior are preserved. Distinguishing
room-capacity rejection from the existing active-lease conflict in the flow
reason is a separate catalog/contract gap.
