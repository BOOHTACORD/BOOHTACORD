# AFK migration replay, 2026-12-02

- Base: `c13abc2dcd1821bc6e8a0835fe7db40ed5d7f2c8`.
- Production delivery run `46901089040` reported failure after
  `migration_started`, before `migration_completed`. No production SQL error or
  row contents were observed; its precise cause remains unconfirmed.
- The attempted upgrade from `8af1adc` to `74f9361` adds
  `0069_voice_recovery_intents.sql`. Its historical migration `0015` narrows a
  constraint that `0068` expanded to include `AFK_MOVE`.
- On disposable PostgreSQL 17.6 with synthetic data, replay of the old source
  failed at `0015` with SQLSTATE 23514 when an `AFK_MOVE` lease existed; the
  control database without that lease completed replay and migration `0069`.
- A focused integration test failed before the code change and passed after it.
  The full migration package passed on pinned Go 1.26.4 and PostgreSQL 17.6,
  with no skipped Go tests. The test container was stopped and removed.
- Hosted PR CI, production database inspection, release build, deployment and
  post-release smoke: NOT_RUN when this record was written.

The isolated reproduction does not establish that production contains an AFK
lease or that migration `0015` caused the observed production failure.
