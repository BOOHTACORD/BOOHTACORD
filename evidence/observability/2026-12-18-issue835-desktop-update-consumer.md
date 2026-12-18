# #835 — Desktop update phase consumer

- Date: 2026-12-18. Base `26c7b93b50125a62ec6d702a4a0df782c7ef1309`.
- Tested staged source tree `217010cef0ad0ef90fad4637296593aa8a33127c`. Source identity before and after identical, worktree digest `473bc3b8f29dad352f734bf0ede308010d83f483c53f3717f2120c7b18c16f72`.
- Windows Flutter 3.47.7 / Dart 3.13.5, Go 1.26.4, Collector 0.161.0, Tempo 2.10.3, Grafana 13.3.0. Running Flutter source version `1.0.61`; fixture target `1.0.2` with synthetic release metadata.
- Existing native test engine and production coordinator, actual SDK, production relay handler with a synthetic authenticated principal, actual owned Collector/Tempo/Grafana. The package staging adapter and failing native apply are controlled fixtures; no installed package, physical or production action was run.

## Changes and tests

`desktop.update` now provides a bounded optional claim of the running client version independently of the offered target `version`. The existing relay validates the claim against the shared version contract. The legacy producer remains anonymous after sanitization. Existing platform validation, closed phase/reason vocabularies, duration range, legacy compatibility and update trust/apply behavior are preserved.

New GLOBAL panel 93 on the existing Traces UID uses the source platform, producer and optional client-version filter. It requires All for user/session/visit/flow/operation/media/outcome/API version because this legacy observation has no such attribution. Its rows show entry into a phase, including an explicit failure, and elapsed time since the preceding transition. The first elapsed value can include idle. The target version and phase do not attest a successful installation.

The new regressions failed in the baseline because the SDK/relay did not carry the running client version, panel 93 was absent, and the catalog wrongly described the desktop legacy record as flow-core attributes. After implementation, focused Go relay packages passed, the combined focused Flutter suite passed 21 tests, native runtime executed all 16 coordinator tests, and exact dashboard/catalog tests passed. Targeted `dart analyze` of the production emitter and three coordinator tests returned no issues. Product-map and generated catalog/flow checks passed. The full native Linux Contracts check on tree `217010cef0ad0ef90fad4637296593aa8a33127c` passed 2472 Python tests (44 skipped) and the pinned verifiers; complete Linux backend static (`go vet ./...`, `go build ./...`) passed. Only this evidence record changes that tree.

## Actual stored result

The Windows native test engine exercised the real coordinator from package preparation through a controlled native apply failure. The actual SDK exported five records through the private relay. Tempo trace-ID lookup independently confirmed one of each phase `download`, `stage`, `ready`, `apply`, `failed`, with platform `windows`, running-client `1.0.61`, and target `1.0.2` on every record. The failed record carried `native_apply` and error status. No legacy user/session/schema attribution survived. The unavailable installation completion/rollback, external download manifest trust or macOS execution were not demonstrated by this fixture.

The dashboard source query was executed directly against Tempo and through the provisioned Grafana datasource proxy. Each listed scope returned the same exact five trace IDs or no trace IDs, as expected.

| Actual query scope | Tempo / Grafana rows |
| --- | ---: |
| All; matching Windows and running client version; Windows/macOS multiselect with two versions | 5 / 5 each |
| macOS; target version mistaken for running client; different producer | 0 / 0 each |
| Selected user, session, operation, outcome or API version | 0 / 0 each |

Panel 93 solo screenshot reviewed at source resolution 1500×850. All five rows show the distinct versions, known phase and failure reason. Non-failure reasons render `unknown`, the failure displays `error`, and all nine useful columns (including trace link) fit without truncation. The first rendering showed unused technical columns; they were hidden and the actual final source was rerun. No count is inferred from sampled rows.

Final runtime receipt `.out/issue835-desktop-update-consumer/runtime.json` SHA-256 `5f593f417dd3657f37ac7b5ea476b7b2491a1e16c59b7595f9aff46188b9bce6`. Final screenshot `desktop-update-panel93.png` SHA-256 `e990a5b12d87e06a84ba6d3d612286fbe3841737a93a42756dcdcab89713d434`. Final owned runtime took 39.453s, cleaned all its containers/networks/volume, and left existing tracing services untouched.

| Acceptance | Result |
| --- | --- |
| Actual Windows SDK and coordinator with controlled apply failure; stored Tempo and Grafana consumer | PASS |
| Installed N→N+1 / signed rollback; macOS actual runtime; physical media | NOT_RUN |
| Production publication, installed client deployment and active production Grafana readback | NOT_RUN |

Hosted CI and master merge are tracked separately in the PR and issue. No new release or production authorization is implied.
