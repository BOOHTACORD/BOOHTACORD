# Catalog and Android notification build checks

31 December 2026. Codex, Windows 11 / Chrome, Flutter 3.47.7 and isolated Linux.
Base `de61ee681d0837c29abea2f5fa4888472d13b8fb`, candidate `codex/release-catalog-and-push`.
Scope is repository integration. No production mutation or native publication.

- Observed before the change via public GET. The Web receipt advertised
  `web-browser-stable-r67` 1.0.59 while the browser/stable/any policy in
  revision 52 returned r64 1.0.56.
- PASS. `python -m tools.release.client_updates.sync --published` checked revision
  53 against public release metadata and the Web identity. The Go catalog
  parser and HTTP handler returned r67 1.0.59 in a local test overlay.
  Windows signed promotion and catalog permissions passed with OpenSSL.
- PASS. `node tools/verify/landing_downloads/downloads.test.cjs` and Chrome on
  local HTML at widths 1440 and 390 showed Windows Setup and macOS ZIP
  1.0.68, Android arm64 1.0.59. At 360 with the catalog request blocked,
  version labels switched to release searches and direct downloads stayed hidden.
  No horizontal page overflow. The README images use Web fixtures and local icons.
- PASS. Web update unit tests (25) and required-update Playwright cases (2).
  At 393 and 1440 the focused reload button and dialog fit on screen and the
  draft stayed visible behind the blocking layer. Test data only.
- PASS. `node --test tools/qa/production_smoke/scenario.test.mjs` rejected
  stale ID, order, version and withdrawn Web targets with mock responses.
- PASS. Android build command and offline configuration tests covered missing,
  malformed, duplicate, explicitly disabled and synthetic configured inputs.
  A local Flutter test consumed the generated defines, checked driver support and
  accepted the matching namespace and relay pin while rejecting a staging mismatch.
  All 11 existing Flutter notification tests also passed.
- The full Python tools suite requires Linux dependencies and POSIX semantics.
  Windows encountered unavailable modules and host-specific filesystem failures.
  The Linux contracts run passed with conditional skips. The focused Windows
  contract check passed with the pinned Dart SDK.
- NOT_RUN. Firebase project, publisher relay, signed APK, device enrollment,
  background delivery, installed desktop upgrade and live deployment smoke.
  Provider configuration and approval for a separate release are still required.
