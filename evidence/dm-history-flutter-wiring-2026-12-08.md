# Issue 877-5: Flutter DM history wiring to the pinned transport DTOs — 2026-12-08

Worktree `Q:\Codex\boohtacord-web-877-dm-contract-20261208`, branch
`codex/web-877-dm-contract-preflight`, on top of the uncommitted #877-3/#877-4
tree (Go and Web independently accepted at sha
`a74cff03e58ccd1b813d9decdb10a6e4d60cbc86bff777068247838aa6efdfcd`). This record
covers Dart-only wiring plus two shared-corpus regression rows; it is not a
release and closes no product gate.

## Scope

- `clients/flutter/lib/src/features/direct/history/api.dart` — the live GET for
  `GET /api/v1/direct-messages/{directMessageID}/messages` now runs the
  installed client's guards first, then decodes the envelope with the generated
  `DirectMessageMessagePage` (messages + next_cursor), and maps the domain
  object from the generated item/preview/attachment fields.
- `clients/flutter/lib/src/features/direct/history/legacy_item_guard.dart` (new
  helper, the only added file) — replays the installed
  `DirectChatMessage.fromJson` evaluation order per item so failures keep the
  historical TypeError/FormatException categories and order (a null required
  `id` fails before an unparsable `created_at` FormatException), and returns a
  normalized non-mutating copy plus the raw filtered mention list.
- `contracts/direct-message-history.fixtures.json` — exactly two new
  representative rows: `duplicate-mention` (schema/web reject via
  `uniqueItems`/`parseMentionIds`; installed Flutter accepts and keeps order
  and duplicates) and `null-reply-author` (schema/web reject; installed
  Flutter rejects with TypeError). Existing rows and expectations unchanged.

No Go/Web/OpenAPI/generated-file/session/Origin/ACL/`models.dart`/realtime
changes. The generated DTOs do not replace the runtime policy of installed
clients: mentions keep a raw `List<String>` (the generated `Set` drops
duplicates), `client_message_id` keeps the raw nullable read, and dates keep
`.toLocal()` instants; attachment validation stays on
`parseMessageAttachments` before the generated decoder.

## RED (before the fix, same tree)

- Independent differential `.out/877-codex-preflight/legacy-differential/`
  (old receipt `flutter-extended-legacy.json`, raw inputs
  `extended-cases.json`, witness `flutter_probe_test.dart`): **28/40 exact**.
  12 divergences: 10× `TypeError` → `CheckedFromJsonException` (null/numeric
  required `id`/`direct_message_id`/`author_id`, numeric `body`/`deleted`/
  `reply_to_id`, wrong preview `id`/`author_id`/`body`/`deleted`), 1×
  `TypeError` → `FormatException` (id-before-date order), and
  `duplicate-mention` accepted but deduplicated by the generated `Set`.
- Shared corpus RED: `flutter test test/direct_message_history_corpus_test.dart`
  failed exactly the two new rows (duplicates lost; `CheckedFromJsonException`
  instead of `TypeError`), 20/22 otherwise green.

## GREEN (after the fix)

Native Flutter 3.47.7 / Dart 3.13.5 (`Q:/Codex/issue689-flutter-sdk-ntfs`),
all local, none of them GitHub Actions:

- **PASS** Differential 40/40 exact. From `clients/flutter` with
  `DM_REVIEW_INPUT`/`DM_REVIEW_OUTPUT` pointed at `extended-cases.json` /
  `flutter-extended-candidate.json`:
  `flutter.bat test --no-pub --reporter expanded` on
  `.out/877-codex-preflight/legacy-differential/flutter_probe_test.dart`, then
  `python .out/877-codex-preflight/legacy-differential/compare_dart.py
  .out/877-codex-preflight/legacy-differential` → `Flutter HTTP history legacy
  compatibility: 40/40 exact outcomes`, exit 0. Repeated after `dart format`.
- **PASS** Shared corpus Flutter 22/22
  (`flutter test --no-pub test/direct_message_history_corpus_test.dart`),
  including the two new rows; the pre-existing 20 rows stay green.
- **PASS** Remaining native Flutter leaf checks 12/12:
  `test/history_pagination_api_test.dart` (8),
  `test/realtime_scope/direct_history_socket_fence_test.dart` (2),
  `test/conversation_scope/history_test.dart` (2). Native total: 35 checks
  (22 corpus + 1 differential witness + 12 leaf).
- **PASS** Web corpus consumers of the changed fixtures: `npx vitest run
  src/direct_message/direct_message_history_corpus.spec.ts` in `clients/web` →
  22/22 (the two new rows are rejected by the current web parser without any
  web change).
- **PASS** Python corpus: `python -m unittest
  tools.verify.openapi_parity.test_history_corpus -v` → 5 tests OK; the new
  payloads validate as `schema: invalid` against the exact OpenAPI schema
  (`uniqueItems` and required-string type respectively).
- **PASS** Contracts gate after the fixtures change: `pwsh -NoProfile -File
  tools\verify\contracts\verify-contracts.ps1` exit 0, ends `Contracts OK.`
  (schema lint OK, parity OK 138 public operations, DTO drift check
  `DM history transport DTO leaves match the pinned regeneration.`, 35 tests
  OK).
- **PASS** `dart analyze lib/src/features/direct/history` → `No issues
  found!`; `dart format --output=none --set-exit-if-changed` clean on both
  Dart files.

## Not run / limitations

- **NOT_RUN** GitHub Actions (including the modified `ci-contracts.yaml`);
  no browser run and no Go/Web re-verification — those were accepted on this
  tree before this packet and the reviewer repeats the needed checks.
- The Go producer corpus test was not re-executed: the two new rows carry no
  `seed`, and `TestHandlerEmitsCorpusFixtures` only iterates seeded rows
  (verified by reading the test), so its result cannot change.
- `flutter-extended-candidate.json` in the differential directory was
  regenerated by the passing probe runs (it is the witness output, not a
  receipt); the old receipt `flutter-extended-legacy.json` and the raw inputs
  are untouched.
## Independent acceptance on 2026-12-08

- **PASS** Flutter 3.47.7 / Dart 3.13.5 completed 35 native checks. Replaying all 40 wire cases against the old and new transports produced byte-identical results (SHA-256 `289BE6DB3048FAF78AEE9B6F4A276AEDE5E9993A6B69A1B2DFCA85F297101A29`). The history leaf passed Dart analysis and formatting.
- **PASS** The Web direct-message and conversation suites completed 339 tests; `vue-tsc --noEmit` passed. The native Go history package passed its seeded fixture cases. The native contracts gate passed 35 tests, OpenAPI lint, parity for 138 public operations with four private exclusions, and all 18 generated source files matched the pinned regeneration and the prior accepted bytes.
- **PASS** Chromium 153 repeated nine history checks on freshly built Web assets, Go, PostgreSQL, and Caddy using the real HTTP transport and test accounts. The checks covered empty history, cursor pagination, access and HTTP errors, session and Origin semantics, visible history, replies, attachment upload and access, and deletion redaction. Source fingerprint `6a53aa216549194c22e3cf2c5951350a1404ce61715793519a770a0773e8ffb7`; sanitized runtime receipt SHA-256 `66CD6DAD5A432CBEFC2791EC62598E42370FA797959DBC93C1A2229F4B49CF23`. The test-owned stack was removed after the run.
- **PASS** SPEC traceability checked 39 requirements, 10 capabilities and four normative documents. CAP-10 records the implemented history endpoint as the pilot.
- **NOT_RUN** GitHub Actions, production, and physical-device release testing. The broader local Windows CI wrapper still encounters the same pre-existing failures seen on the clean base; the targeted contract gate above passed.
