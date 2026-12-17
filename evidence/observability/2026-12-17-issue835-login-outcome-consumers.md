# #835 · Login HTTP and issued-session views

## Scope and baseline

Master `0d8808cf7ba140b30899497f90e098bbda90e372` contained no dedicated
consumer for `app.auth.signed_in` or `auth.login.server`. The private
disposable API, PostgreSQL, Redis, LiveKit, Collector 0.161.0, Tempo 2.10.3
and Grafana 13.3.0 produced the following stored trace graphs.

| Request | HTTP | Root event | Service stage |
| --- | ---: | --- | --- |
| First account | 204 | signed_in | success / none |
| Second account | 204 | signed_in | success / none |
| Incorrect password | 401 | signed_in.rejected | rejected / permission_denied |
| Unknown account | 401 | signed_in.rejected | rejected / permission_denied |
| Malformed request | 400 | signed_in.rejected | absent |
| Re-login to second account | 204 | signed_in | success / none |

All six HTTP roots had absent user and session attributes. The five
service spans had the corresponding HTTP span as parent. The successful
service spans contained the actually issued account and separate session
identities, including the re-login. Both rejected service spans had absent
identity. The incorrect password and unknown login marker were absent from
the stored trace graphs. All test identities were disposable.

## Candidate

The provisioned dashboard targets, datasource and transforms matched the
repository definitions for panels 81 and 82. Execution through the real
Grafana Tempo proxy verified projected attributes and trace membership.

| Probe | HTTP panel 81 | Service panel 82 |
| --- | ---: | ---: |
| All, 15m / 6h / 24h | 6 / 6 / 6 | 5 / 5 / 5 |
| First account and session | 6 | 1 |
| Unknown account selector | 6 | 0 |
| Wrong version, platform or producer | 0 each | 0 each |
| Second account | Global | 2 |
| Each of second account's two sessions | Global | 1 each |
| Mismatched account/session | Global | 0 |

The HTTP projection contained 204 × 3, 401 × 2 and 400 × 1. The service
projection contained success × 3 and rejected × 2, the expected reason,
stage and identity for every result. An actual headless Chromium session
expanded the technical row, rendered the Russian field labels and verified
six and five visible trace links. The HTTP table showed no identity columns.
The service table displayed the trace link before identity columns, and
`unknown / no data` for rejected identity. At the observed panel width,
the long identifiers and trailing columns require horizontal scrolling.

The focused regressions were red before adding the panels and catalog
references, then green. Full focused dashboard and signal-catalog suites
passed (60 and 57 tests); the 316-entry generated catalog and product map
are current. The two signal consumer reviews are now `declared_consumer`.
Delivery remains `NOT_RUN` in the generated source catalog.

## Source-bound receipts

- Baseline: `b142800b3809c968d2803791fcb4439374133b277b4b598da2ee6e3e065166a4`.
- First candidate: `c71d7d424fa981dc545bd33dba15fd7a710ca78444a83cbd9bafc8c39053d1ba`.
  The query checks passed; the browser probe used untranslated header names
  and therefore failed its own assertion. Corrected the probe to match the
  actual configured display names without editing product source.
- Passing candidate: `b18f9bd3ed9d73a788013d0d7507eecd89ee97e426386e83a5a71223dcfa5d2e`.
  Worktree fingerprint stable `bf06fad0858bb3499532d24fd4ac1b3b4ab94865ec5f85e65fee94c8af535e15`.
- Runtime dashboard file SHA-256 `d515606b6a47ea0e1ae4996aa97c6e0a4e27ada6fb458e195e825371bd014d69`.
- Reviewed screenshots SHA-256 (81) `a304c8ab5192b0c3defbd0bdbf190bf47242e0158e235fe6ec19d76038813912`,
  (82) `3884ef00d3a3f6be099d2a406e5c98c9a6bd8dad25ee1c0f5742786477baebd2`.

All four owner-scoped Docker resource counts were zero after teardown.
The actual 429 and 5xx cases were outside this bounded login probe;
production delivery, installed client correlation and the broader historical
audit remain open. The raw receipts and screenshots are retained locally.
