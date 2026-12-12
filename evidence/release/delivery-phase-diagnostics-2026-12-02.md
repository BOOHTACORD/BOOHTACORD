# Delivery phase diagnostics, 2026-12-02

- Base: `c259716559d84684746571f232ce114c9e03aead`.
- Context: production delivery run `46733084198` attempts 1 and 2 failed;
  both public receipts omitted the detailed phase and reported remote completion
  as `UNKNOWN`. The cause of the transfer or installation failure is unproven.
- Regression: a measured duration of `1800.01` seconds caused the receipt
  validator to discard an otherwise valid failed timeout phase. The new test
  failed before the validator change and passed afterwards.
- Focused receipt, phase and transfer tests: 25 passed in Linux and Windows.
  The existing transfer fixture was corrected to write LF on Windows.
- Native Linux contracts: PASS on the changed code; the Python suite ran 1,985
  tests with 28 skips. Of those, 18 require macOS, nine require an isolated
  Tempo runtime and one requires Windows. The Windows test passed separately.
- Hosted PR checks and production delivery of the source containing this
  diagnostic change: NOT_RUN at the time of this record. Production basic
  scenario smoke for the attempted release: NOT_RUN; the install did not pass.

This diagnostic change does not establish why production delivery failed, or
attest that the target release was installed.
