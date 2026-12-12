# #835 · Browser read-cursor race

The local Chromium fixture exercises the message deletion race through the
production Web and API paths, owned PostgreSQL, Collector, Tempo, and Grafana.
The source is `1681888c93d7cf13fb90ca6de7a80c7d647b6095`. The two browser contexts use separate
synthetic users.

1. The reader opens the channel and advances its cursor to a displayed
   baseline message. The API returns HTTP 200.
2. The browser selects a second displayed message. The fixture briefly holds
   dispatch of the original request in the renderer. The separate sender
   deletes that message through the actual API, and the original fetch
   proceeds unchanged. The reader receives HTTP 404 `NOT_FOUND`.
3. A database checkpoint before the next message confirms that the deletion
   persisted and the read cursor still points to the baseline.
4. A newer visible message advances the cursor with HTTP 200. PostgreSQL
   confirms the new cursor. Chromium makes one cursor attempt for the deleted
   candidate.

The fixture waits for the three exact client span IDs in acknowledged relay
batches before closing Chromium. Through Grafana, each API span links to
its exact client request and retains its real route and status. Only the
HTTP 404 produces `app.channel.read_cursor.unavailable`, exactly once and
with no event attributes. Synthetic content and channel or message IDs are
absent from the selected traces.

Run `python -m tools.qa.tracing_flow.read_cursor_race.flow` from the root with
the local dependencies described in the [runtime setup](../../tools/qa/tracing_flow/README.md).
The fixture uses an owned disposable Docker stack. Deployed Grafana and
packaged-client acceptance remain open.
