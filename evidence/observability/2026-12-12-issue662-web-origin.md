# Web telemetry remains bound to its origin for #662

The 12 December 2026 run used Web source
cf4e3599255feb8541a8f141e4bc052e741d0a65, Chromium 153.0.8010.12,
Playwright 1.63.0 and Node 24.18.0. The test bundles the product Web
telemetry processor with Vite 8.3.0 and serves it at two local origins.
Each origin sets a different synthetic, host-only HTTP cookie.

The same browser page sends a baseline trace to the first origin.
Its relay fixture accepts that trace and holds the next export open.
The browser navigates to the second origin before the exporter timeout,
then sends one new trace. The fixture checks the request count, exact
origin, host-only cookie, telemetry binding and protobuf body for each
request. The second relay receives its own record. The first document's
pending request closes after 56 ms on the first run and 53 ms on repeat.

Seven focused native Web tests passed. A temporary negative control
disabled credential sending in the local test checkout. The request
assertions rejected that run. The product source was restored before
running the passing repeat.

Run the [browser probe](../../clients/web/tests/telemetry_origin/probe.mjs)
from the root after installing the locked Web packages and Chromium.

The fixture observes actual browser HTTP delivery to an in-process relay.
Collector and Tempo storage, installed native callbacks, and deployed
observability remain open under [#662](https://github.com/BOOHTACORD/BOOHTACORD/issues/662).
