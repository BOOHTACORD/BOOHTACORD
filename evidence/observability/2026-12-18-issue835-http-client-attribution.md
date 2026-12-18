# Issue #835 — authenticated HTTP client version and platform

Base `0855850d68c0835faa43cf919043c0a629738586`.
Tested source tree `b96ef84be1e33566f35bbc3ac7bb79a14335ba96`.

## Defect and verification boundary

The preceding exact DM history fixture found no `client.platform` on API
HTTP spans, including the actual Web composer request. Existing action
bindings required an active flow and did not annotate ordinary requests.
The regression tests failed on absent ordinary-request attribution in Go,
Web and the Windows Flutter engine. Same-origin authenticated HTTP now
carries optional bounded platform and numeric release claims; the server
accepts them only after session authentication and a single matching
`X-Telemetry-Session` binding. Missing, invalid and ambiguous claims remain
unknown. Claims are diagnostic metadata with no authorization authority.
Routine polling suppression, producer service, API release identity and
business HTTP outcomes preserve their existing contract.

Eleven existing HTTP dashboard queries expose independent client platform,
client version and API version filters. The global failure views preserve
global scope. The session summary retains its existing grouping; details
and mapped events show the optional fields. All includes unknown values.
The source catalog has 318 records; the normalized HTTP row now declares
the authenticated binder as a producer and lists the optional metadata.
Source fingerprints changed for thirteen other existing records; this
fixture establishes the normalized HTTP contract. Other changed producer
identities require separate runtime observations.

## Actual isolated readback

The disposable stack ran a production Web build in Chromium, the actual
Windows Flutter test engine and `TracingHttpClient` over real TLS, the
Go API, PostgreSQL, Collector, Tempo and provisioned Grafana. Both actor
sessions authenticated against the real API. The Web send was performed
from the ordinary DM composer and appeared on the receiver. The native
transport created the DM through the actual API. Negative requests used
the browser session with explicitly controlled headers.

| Exact stored API result | HTTP | Platform | Client version |
| --- | ---: | --- | --- |
| Initial raw DM creation | 201 | unknown | unknown |
| Web composer send | 201 | web | 1.0.56 |
| Legacy request | 201 | unknown | unknown |
| Foreign session binding | 201 | unknown | unknown |
| Invalid platform/version | 201 | unknown | unknown |
| Windows Flutter HTTP client | 201 | windows | 1.0.61 |

Each stored span matched the exact request parent, normalized route,
expected bounded DM event, authenticated actor/session and API source
version. No conversation identifier, private message marker or invalid
header value appeared in the inspected traces. The separate Web and Windows
versions matched the current registered build metadata. Grafana panel 83
returned all six exact observations for 15m/6h/24h, 5/1 by actor/session,
one each by Web/Windows or their client versions, and one each by combined
platform/client/API version. Wrong platform, client version, API version
and producer selectors returned zero of the six. All eleven changed
TraceQL queries executed with All and known Windows filters.

The initial provisioned UI review detected hidden attribution columns.
The final column order places platform/version before the actor identifiers.
The rendered table showed both known platforms, both versions, HTTP result,
normalized route, missing values and trace links. The first capture clipped the attribution column headings and unknown values.
The final 150 px columns display the headings and all observed client values
in full; actor/session and API detail columns remain horizontally scrollable.
The screenshot records the disposable synthetic Grafana instance.

The prior LiveKit source review pins the shared Web tracing entrypoint. A new
source-only supplement records the exact changed bytes and scoped HTTP evidence.
The previous physical and voice handoff receipts retain their original source.

## Checks and receipts

- Focused native Go packages: six passed, including authenticated middleware,
  binding, relay and shared validation. Focused Vitest: nine passed.
  Focused Windows Flutter engine: four passed. Full Web unit: 2310 passed.
  Full Flutter unit: 2169 passed, five existing skips. Analyzer: zero errors
  or warnings with the project nonfatal-info invocation.
- Dashboard tests: 36 passed; source catalog/build and dashboard regression
  invocation: 27 passed. Catalog and product map generation checks passed.
- Exact owned runtime receipt: `.out/issue835-http-client-attribution/runtime.json`
  SHA-256 `5f0b65f2718c6a136b18489582e83d0be23b8d46558dad017d015b4214a41e67`.
- Exact Grafana panel capture: `grafana-panel83.png` SHA-256
  `936e395320e0ebcc3aef758f8d84e9194556c4abb11c07193695dbfc70383d8d`.
  Dashboard bytes SHA-256
  `3e5f80603d9935782ee306797332f26288d6503e1f73bfde02114a92573b2798`.
- Source identity was unchanged throughout the final owned runtime; zero
  owned containers, networks, volumes or images remained on cleanup.
- Registered Web local-features source tree `575f377579ab3cb9a2a7bfe78fd4746feb27bdf3`:
  27 PASS stages (including both actual 1440/393 lifecycle/Tempo and source
  stability), one member roster zoom timeout and one screen-profile stage
  with three absent-token skips. The exact one-test retry and three isolated
  SFU retries passed independently. Original report status remains FAIL;
  retained receipt SHA-256 `961c2e9652fae86ac2d41bc63cb85f113caa46d148a10b9f18df935d652ac5da`.
  The final source tree moves header cloning into the existing helper,
  widens the two Grafana attribution columns and consolidates catalog tests.
  Full Web unit, focused catalog/dashboard and the isolated Web/Windows HTTP
  proof were repeated on that final source. Relevant actual/component
  screenshots were reviewed; no blanket visual baseline approval.


Local transport/Tempo/renderer acceptance: PASS for this isolated source.
Installed Windows release, Android/iOS device, physical media, production
publication and deployed Grafana readback: NOT_RUN in this verification.
The full issue remains open pending its other required observations.
