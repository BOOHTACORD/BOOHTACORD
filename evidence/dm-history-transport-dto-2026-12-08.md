# Issue 877-4: pinned DM history transport DTO generation — 2026-12-08

Base `efa9a75d4a2a123bd0b86853c9aa1c64f53017fe` on `codex/web-877-dm-contract-preflight`, with the uncommitted #877-3 corpus work present in the same tree. This record covers generator/tooling delivery on an uncommitted working tree; it is not a release and closes no product gate.

## Scope

Reproducible generation of the four response DTOs of `GET /api/v1/direct-messages/{directMessageID}/messages` (`listDirectMessageHistory`) — `DirectMessageMessagePage`, `DirectMessageMessageHistoryItem`, `DirectMessageReplyPreview`, `TextMessageAttachment` — into three model-only leaves, plus a drift check registered in the existing contract chain. No generated API clients, no auth changes, no new HTTP implementation, no product routing or validation wiring (deferred to the next packet).

Delivered files (all generated content is machine-produced, never hand-edited):

- `backend/internal/chat/list_direct_message_history/transport/` — 4 model files + `utils.go` (generator `go`, `--package-name transport --type-mappings integer=int64`).
- `clients/web/src/direct_message/transport/` — `models/*.ts` ×4 + `runtime.ts` (generator `typescript-fetch`, `--type-mappings DateTime=string`).
- `clients/flutter/packages/dm_history_transport/` — authored `pubspec.yaml`, `pubspec.lock`, barrel `lib/dm_history_transport.dart`; generated `lib/src/model/*.dart` ×4 and `*.g.dart` ×4 (generator `dart-dio`, DTO-only, `skipCopyWith=true`; `.g.dart` from `json_serializable` via `build_runner`).
- `tools/contracts/dm_history_dto/` — `lock.json`, `toolchain.py`, `generation.py`, `generate.py`, `check.py`; Taskfile tasks `generate:dm-history-dto` / `check:dm-history-dto`; drift check invoked from `tools/verify/contracts/verify-contracts.ps1`.

## Environment

Windows worktree. Go 1.26.4 windows/amd64; OpenJDK Temurin 21.0.11+10 (local `java`); Node v24.18.0; Dart SDK 3.13.5 stable (`Q:/Codex/issue689-flutter-sdk-ntfs/bin/cache/dart-sdk`); OpenAPI Generator CLI 7.28.0 JAR SHA-256 `5790e99b92fb0d3c423aebe524222fbb7b835e7088bafcc4f241f93f73845b00`; `contracts/openapi.yaml` SHA-256 `00a4d4c7d804bfa866158dc7e4fa3d5d8476283bf1c7b3f4aefc64f0ffb633f8`; `tools/contracts/dm_history_dto/lock.json` SHA-256 `793d91ac2a50b3ef8b8f31b7f41281c66a05bfcfc803279dfbc25c8033830dda`. Pinned Dart serialization stack resolved exactly: `json_annotation` 4.12.0, `json_serializable` 6.15.2, `build_runner` 2.16.2.

The canonical `contracts/openapi.yaml` is used unmodified as generator input; an allowlist in `lock.json` selects the four response schemas after generation. No spec projection, no re-authored schema graph, and the `SessionCookie` security scheme is untouched.

## Results

- **PASS** Reproducible generation. `python -m tools.contracts.dm_history_dto.generate` regenerates all three leaves from the pinned JAR and pinned Dart toolchain (exit 0; go 5 files, typescript 5 files, dart 8 files). `dart pub get` + `dart run build_runner build` produce the `.g.dart` parts; the hosted `pubspec.lock` is delivered with the leaf (working tree only) so the serialization stack stays pinned.
- **PASS** Drift check, two clean runs. `python -m tools.contracts.dm_history_dto.check` regenerates into a fresh temporary folder, compares the produced and in-tree file lists against the allowlist and compares content with CRLF→LF normalisation (worktree uses `core.autocrlf=true`, generator emits LF). Both runs printed `DM history transport DTO leaves match the pinned regeneration.` and exited 0 (`.out/dm-history-dto/check-clean-1.log`, `check-clean-2.log`).
- **PASS** Negative control. Appending one line to the in-tree `model_direct_message_message_page.go` made the check exit nonzero with `model_direct_message_message_page.go: committed content differs from the pinned regeneration` (`.out/dm-history-dto/check-drift.log`); re-running `generate` restored the file and the following check exited 0 again (`check-after-restore.log`, `check-final.log`).
- **PASS** Contract chain registration. `pwsh -NoProfile -File tools\verify\contracts\verify-contracts.ps1` exited 0 and ends with `Contracts OK.` (`.out/dm-history-dto/verify-contracts.log`), running the #877-3 python corpus suite, OpenAPI lint/validate and the new drift check together. `python -m tools.verify.action_pins.lint` exited 0 and `python -m tools.ci.toolchains.auxiliary` printed `PASS: auxiliary SDK declarations and reviewed native build inputs` after the `ci-contracts.yaml` toolchain additions (pinned `actions/setup-java` + local `./.github/actions/flutter-setup`).
- **PASS** Go compilation and corpus. `go -C backend vet ./internal/chat/list_direct_message_history/...` and `go -C backend build ./internal/chat/list_direct_message_history/transport/...` exited 0; `go -C backend test ./internal/chat/list_direct_message_history/...` exited 0 (api, postgres and transport packages). `TestHandlerEmitsCorpusFixtures` passed with its five subtests (`.out/dm-history-dto/go-corpus.log`).
- **PASS** TypeScript compilation and corpus. `npx vue-tsc --noEmit` in `clients/web` exited 0 (`.out/dm-history-dto/vue-tsc.log`); `tsconfig.json` includes `src/**/*.ts`, so the generated `transport/models/*.ts` are type-checked. `npx vitest run src/direct_message/direct_message_history_corpus.spec.ts` passed 20 tests (`.out/dm-history-dto/vitest-corpus.log`).
- **PASS** Dart compilation and corpus. `dart pub get` and `dart analyze` in `clients/flutter/packages/dm_history_transport` exited 0 with `No issues found!`. A scratch runtime probe (`.out/dm-history-dto/aot-probe`, not committed) compiled against the package by path, decoded a corpus-shaped page and re-encoded it: `round_trip_identical=true`, exit 0. `flutter test test/direct_message_history_corpus_test.dart` passed 20 tests (`.out/dm-history-dto/flutter-corpus.log`).
- **PASS** Python corpus. `python -m unittest tools.verify.openapi_parity.test_history_corpus -v` ran 5 tests, `OK` (`.out/dm-history-dto/py-corpus.log`).
- **NOT_RUN** The modified `.github/workflows/ci-contracts.yaml` has not executed in Actions. The CI job declares Temurin 17.0.20+101 and Flutter 3.47.7 while local generation and checks ran on JDK 21.0.11 and Dart 3.13.5; the JAR is version-pinned and the generator is Java-8 compatible, but the 17-based run is unobserved.
- **NOT_RUN** Product wiring and validation: live `GET` routing through the generated DTOs, removal of duplicated client/server model definitions, mapped-value and old-payload compatibility checks, and the pilot SPEC update. These belong to the next packet by scope.
- **LIMITATION** The generated TypeScript models are type-checked but not yet imported by product code, and `dm_history_transport` is not yet a dependency of the Flutter app. The Dart package has no `dio` dependency and no HTTP surface; it is model-only.

## Post-acceptance generator rework

The 877-4 acceptance review reproduced one bootstrap failure and one dependency-pinning gap. Both are corrected here on the same uncommitted working tree. The OpenAPI Generator model, its pinned URL and SHA-256, the canonical `contracts/openapi.yaml`, the client policies and the four allowlisted response schemas are unchanged; the regenerated Go/TS/Dart DTO bytes are byte-identical to the 877-4 delivery — the SHA-256 of all 19 files under the three transport leaves was recorded before and after `generate` and compared with `FC: no differences encountered`.

### Generator bootstrap download (`toolchain.py`)

`_download` used to open the final cache path before reading, so a `ConnectionResetError` before the first byte left a zero-byte JAR at the default path; every later `jar()` call then skipped the network and failed forever on the empty-file checksum `e3b0c442…` until manual cleanup. The download now streams into a unique sibling temp file (`<name>.<uuid4>.part`) under a bounded 60 s socket timeout and a 64 MiB ceiling, verifies the SHA-256 incrementally, and only then atomically `os.replace`s it onto the target; any exception deletes the temp file. An explicitly supplied preexisting JAR is still never re-downloaded or overwritten — `jar()` checksums it and fails closed.

- **PASS** Synthetic first-read reset. The independent control `.out/877-codex-preflight/bootstrap-reset-control.py` (machine-local, not committed) patches `toolchain.urllib.request.urlopen` to raise `ConnectionResetError` before the first byte: the reset propagates, `cached_after_interruption=False` (no zero-byte final file), and the next `jar()` call re-downloads once from the pinned archive and returns the cached path. Command `python .out/877-codex-preflight/bootstrap-reset-control.py`, exit 0.
- **PASS** Explicit corrupt override. `.out/877-codex-preflight/corrupt-jar-control.py` (machine-local) points `BOOHTACORD_OPENAPI_GENERATOR_JAR` at a wrong-bytes file: `jar()` raises `RuntimeError` on the SHA mismatch, `urlopen` is never called, and the file is left byte-for-byte unchanged. Command `python .out/877-codex-preflight/corrupt-jar-control.py`, exit 0.

### Dart dependency pinning (`generation.py`, `check.py`, `generate.py`)

`dart_build` now runs `dart pub get --enforce-lockfile`, so a missing or changed resolved dependency fails loudly instead of silently rewriting the hosted lock. A shared `generation.dart_leaf` helper copies only the authored inputs (`pubspec.yaml`, `pubspec.lock`, `lib/dm_history_transport.dart`) plus the freshly rendered models into a fresh folder and builds there — never stale generated output. The drift check builds its comparison leaf this way; the in-place generator builds the Dart leaf in a validated temp folder and moves it into the worktree only after every expected file is present, so a failed pub/build cannot leave the delivered leaf with new models but stale or missing `.g.dart` parts.

- **PASS** Enforcement is real. `.out/877-codex-preflight/enforce-lockfile-control.py` (machine-local) writes an inconsistent lock (json_annotation downgraded against the exact `4.12.0` pin) into a temp leaf and runs `dart pub get --enforce-lockfile`: the pub command exits 65 and the lock is not rewritten — rejected, not silently repaired. Command `python .out/877-codex-preflight/enforce-lockfile-control.py`, exit 0.
- **PASS** Delivered lock preserved. The hosted `pubspec.lock` still pins exactly `json_annotation 4.12.0`, `json_serializable 6.15.2`, `build_runner 2.16.2`; the build log shows `build_runner 2.16.2` (not the newer 2.17.1) and `Got dependencies!`.
- **PASS** Byte-identical regeneration. `python -m tools.contracts.dm_history_dto.generate`, exit 0, reproduced all three leaves; the SHA-256 of all 19 leaf files is unchanged from the 877-4 baseline.

### Verification (local native leaves, not GitHub Actions)

Every run below is local native verification on this Windows worktree with the pinned Dart SDK 3.13.5 (`Q:/Codex/issue689-flutter-sdk-ntfs/bin/cache/dart-sdk/bin/dart.exe`, resolved through the git-ignored `.out/dm-history-dto/toolchain.json`) and the preflight JAR. None of them is a GitHub Actions run.

- **PASS** Two clean drift checks. `python -m tools.contracts.dm_history_dto.check` exited 0 twice (`.out/dm-history-dto/rework-check-1.log`, `rework-check-2.log`), each ending `DM history transport DTO leaves match the pinned regeneration.`
- **PASS** Native contract gate. `pwsh -NoProfile -File tools\verify\contracts\verify-contracts.ps1` exited 0 and ends `Contracts OK.` (`.out/dm-history-dto/rework-contracts-gate.log`): `Ran 35 tests … OK`, `OpenAPI 3.1 schema lint OK`, `OpenAPI parity OK: 138 public operations; 4 private exclusions`, and the embedded drift check passed.

### Still not observed

The modified `.github/workflows/ci-contracts.yaml` has not executed in Actions. It declares Temurin `17.0.20+101` and Flutter `3.47.7`, while every local run above used JDK 21.0.11 and Dart 3.13.5 on native leaves; the JAR is version-pinned and the generator is Java-8 compatible, but the 17-based scheduled Actions run remains `NOT_RUN`. Product wiring — live `GET` routing through the generated DTOs, removal of the duplicated client/server model definitions, mapped-value/old-payload compatibility checks and the pilot SPEC update — stays out of scope and is deferred to the separate 877-5 packet, which will connect the transport DTO to the Go handler and the Web/Flutter `history.Read`.

## Portability

No absolute local path is required. `tools/contracts/dm_history_dto/toolchain.py` resolves in order: environment overrides (`BOOHTACORD_OPENAPI_GENERATOR_JAR`, `BOOHTACORD_JAVA`, `BOOHTACORD_DART`), the git-ignored machine-local `.out/dm-history-dto/toolchain.json`, then portable defaults (`java` and `dart` on PATH, and a Maven Central download of the pinned JAR verified against the lock SHA-256). The local override used on this machine only points at the preflight JAR and the supplied Dart SDK.

Run logs are machine-local under `.out/dm-history-dto/` and are not committed. The `flutter test` run regenerated four platform plugin registrant files with line-ending-only differences; they were restored to HEAD so the working tree contains only this packet's changes plus the preserved #877-3 work.
## Final acceptance reference

The accepted cache publishes with `os.link` as an atomic create-if-absent operation. When another caller wins, its cached bytes are checked against the pinned checksum. Independent Windows tests covered 12 parallel caller pairs, valid and invalid competing cache files, a reset mid-transfer, and preservation of the 18 generated outputs after an inconsistent Dart lock blocked regeneration. The native contract verifier also passed on a clean Linux archive with JDK 17.0.21.1 and Dart 3.13.5. Hosted Actions remain unobserved.

The follow-up connected the generated DTOs on the same history endpoint in Go, Web, and Flutter. See [the final product and compatibility checks](dm-history-flutter-wiring-2026-12-08.md#independent-acceptance-on-2026-12-08).

## Publication preparation on 2026-12-08

The shared collector for pinned generator outputs now writes LF, strips trailing horizontal whitespace and retains one final newline. Both publication and the drift check use that same collector. The pinned Dart build uses JIT to run the same builders inside each fresh leaf. It still enforces the committed lockfile. Regeneration matched all 18 prior accepted sources after applying only line whitespace normalization to the prior snapshot. No DTO schema or runtime adapter changed in this preparation. The chat registry records the retained Web and Flutter regression coverage for the migrated history route.
