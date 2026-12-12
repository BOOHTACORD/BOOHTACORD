# #835 · Browser read cursor during a PostgreSQL write fault

This fixture extends the [deleted-message cursor case](2026-12-12-issue835-browser-read-cursor-race.md)
with a separate negative scenario. Two Chromium contexts use distinct synthetic
users. PostgreSQL, the API, Collector, Tempo, and Grafana are disposable.
The source is `27146dc4be95fb4bcd5afdf146a41c953faa9626`.

- The reader advances to the baseline message with HTTP 200.
- The fixture temporarily installs an owned PostgreSQL trigger for one exact
  account, channel and selected message. The row remains visible. The
  original browser fetch reaches the API and receives HTTP 500 `INTERNAL`
  from the failed cursor write.
- At the database checkpoint the baseline cursor remains intact and the
  selected message is still available. The trigger is removed before the
  runner releases the checkpoint. A later visible message receives HTTP
  200 and becomes the cursor.
- Grafana links the three exact browser and API requests by trace and parent
  span. The dependency failure is HTTP 500 and carries no
  `app.channel.read_cursor.unavailable` event. That event is reserved for
  the unavailable-message HTTP 404 in the separate fixture.
- A separate isolated SQL check rejected only the selected update, allowed
  a different account to write, and confirmed that the selected update
  succeeds after removing the trigger.

Run `python -m tools.qa.tracing_flow.read_cursor_db_fault.flow` from the root
using the [isolated runtime setup](../../tools/qa/tracing_flow/README.md).
Deployed Grafana and packaged-client acceptance remain open.
