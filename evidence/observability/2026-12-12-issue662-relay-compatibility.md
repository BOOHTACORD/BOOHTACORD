# #662 · Mixed Web relay compatibility

The isolated run used the production relay handler, a synthetic authenticated
Web principal, Collector 0.161.0 and Tempo 2.10.3. The four OTLP records shared
one freshly generated trace ID. Each record had a separate span ID.

- The relay returned HTTP 202 and reported two accepted and two rejected
  records in its headers. The protobuf partial-success receipt reported two
  rejections.
- Tempo returned exactly the v1 flow and the unversioned legacy record.
  It contained neither the unsupported v2 record nor the unknown operation.
  The v1 record used the verified account, bound session and client
  provenance. The legacy record retained its legacy metadata boundary.
- The stored resource used the Web service and client platform. No synthetic
  DM body, token, spoofed principal or resource canary reached the stored
  trace.
- Two existing Collector metrics checks also passed. The source-specific
  relay counter exposed two expected series with only `job`, `outcome`,
  `platform`, `reason`, `service_name` and `service_version`. Web acceptance
  and iOS rejection retained their separate labels.

Use the [isolated runtime setup](../../tools/qa/tracing_flow/README.md) with
synthetic endpoints. Run the exact package tests from `backend`:

```sh
go test -count=1 -tags tracing_runtime ./internal/observability/ingest_client_traces -run '^Test(RuntimeRelayWebCompatibilityStoresSanitizedV1AndLegacyInTempo|RelayHealthStoredByActualCollector|RelaySourceFailureRemainsDistinctAfterActualCollector)$' -v
```

This checks local telemetry compatibility and storage with real Collector and
Tempo services. Deployment, production dashboards, and packaged-native
acceptance remain open in #662.
