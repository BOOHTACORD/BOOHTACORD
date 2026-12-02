# Deployment subphase diagnostics, 2026-12-02

- Base: `c9a2e983657618d491dbbb0bc29b034e65526b20`.
- Retained delivery run `46892799521` verified source `74f9361`, transferred the
  bundle in 13.61 seconds and received `installer_deployment` after 50.47 seconds
  in the remote install stage. The specific cause remained unknown.
- Immediately after failure, public health returned 200, maintenance reported
  `active: false`, and the web receipt still reported `8af1adc`. These checks do
  not establish voice readiness or complete remote rollback.
- Focused Linux installer, failure privacy and delivery tests: 32 passed. The
  new tests require fixed progress codes and reject malformed or private data.
- Hosted PR checks, production retry with these diagnostics, and post-release
  basic scenario smoke: NOT_RUN at the time of this record.

This diagnostic change does not itself fix or identify the rollout failure.
