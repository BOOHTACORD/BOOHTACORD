# Issue #835 — replayed terminal rows in action history

Base `521b96ffbf29ca83cea43946da2094ea1c8feae9`. Candidate source
tree `afcc94a0dabba548d5aa213b08c6874005b56439`; dashboard bytes SHA-256
`fb8840f949f44d0d7c3000f27373a29762c5cd6dd1fd372757f2d9dc16374340`
match the file provisioned in the Grafana renderer fixture.

## Reproduction on base

The original [Collector outage scenario](2026-12-12-issue662-collector-resilience.md)
recorded identical copies of the same terminal span after export retry.
On the current base, the owned real Chromium/API/PostgreSQL/Collector/Tempo/Grafana
scenario retained four unique committed messages through a 73.3 s Collector
pause. Each selected export made three bounded aborted requests. The two
outage terminals were stored in three identical copies each. With the actual
panel 41 TraceQL expression through Grafana, the four exact terminal identities
(healthy before, early outage, late outage, healthy after) returned row
counts `1,3,3,1` after search caught up. The last healthy trace was readable
by ID in the first read and appeared in search eight seconds later. The
diagnostic therefore retained a FAIL for the immediate search-control
assertion, while proving duplicate projected rows in both reads. Both
disposable runtime attempts cleaned up their owned resources.

The bounded direct repeated OTLP submission control did not reproduce raw
storage duplication. The real retry outage did. The local sanitized receipts
are `9b9f83da2946dc0e0fcaa95607b4c1127f74962e88fcecc3ee810ebaa8f8c06e`
(real outage) and `c8d0b96d5545bcc67665768f6c37f6a8cf7a1413e1f807a0e593033ff791eb77`
(direct replay control). No raw trace identities or message content are published.

## Fix and renderer evidence

Panels 41, 43, 48, 50, 74 and 75 group identical projected rows using the
hidden trace ID, span ID and displayed contents before their existing display
transformations. Different trace identities, distinct stage/attempt identities
and differing projected values retain separate rows. All queries, dashboard UID,
filters, field configurations and data links remain source-identical. The
query retrieval limit precedes grouping, and this is bounded sampled history.

An owned Grafana 13.3.0 browser fixture used the actual Tempo 2.10.3 response
schema and bounded synthetic records from the isolated Collector 0.161.0.
Its read-only response proxy replayed identical rows based on the observed
failure, plus one conflicting projected reason and two different traces
with the same span ID and identical other contents. The original source
rendered three rows for each identical terminal copy. The candidate rendered
the following through its actual table transformations:

| Panel | Raw rows | Rendered rows | Exact trace/span drilldown links |
|---|---:|---:|---:|
| 41 | 12 | 6 | 6 |
| 43 | 4 | 2 | 2 |
| 48 | 21 | 9 | 9 |
| 50 | 3 | 1 | 1 |
| 74 | 5 | 3 | 3 |
| 75 | 4 | 2 | 2 |

Both conflicting reasons remain visible in failed-attempt tables. The
different traces sharing a span ID both retain their exact trace links.
All six table column counts match the original renderer and selected flow
links remain usable. The synthetic 1900 × 950 panel 41 screenshot was
reviewed at source resolution. The raw fixture report, renderer report
and screenshot SHA-256 values are
`4c09f10fce4cd81681959a215ca68e4c02edfe29a2412d8e430a9ced0d2c1ef9`,
`4fefdd80f6408b52de30cc8ae841bcda113b4c475ea48664ab85cb483ed647b6`,
and `f78cb506504cd81c624885d17cbcb09faaf03010579238b7adcfb97910985a`.
The owned renderer containers were removed after verification.

Focused source dashboard tests: 44 PASS, including a regression that fails
on the base and checks group identities, selected fields, no lossy aggregates
and existing recovery sort order. Signal catalog (318 records) and generated
product map freshness PASS. The panel correction addresses presentation of
identical copies; storage replay and delayed search remain observable.
Production publication/readback, installed-native delivery and sustained
capacity acceptance remain NOT_RUN for this change.
