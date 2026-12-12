# Viewer voice recovery during screen sharing (#662)

Windows, 2026-12-11. Local production web build and Go API at
`de110148bfc35826b1efd98ce28f10b0ca41ed90` with this QA change.
[Stack, versions, setup and baseline](2026-12-11-issue662-screen-media.md)
are unchanged. Both Chromium contexts join as listeners on disposable LiveKit.

Run from the checkout root in PowerShell, with the baseline prerequisites:

```powershell
python -m unittest tools.qa.tracing_flow.screen_media.test_screen_graph
$env:QA_VOICE_RECONNECT = '1'
try { python -m tools.qa.tracing_flow.screen_media.screen_flow }
finally { Remove-Item Env:QA_VOICE_RECONNECT }
```

[The fault](../../tools/qa/tracing_flow/screen_media/voice_reconnect.mjs)
closes the viewer's live signaling socket and connected RTCPeerConnections
during changing video. All existing sockets and peers are excluded from
the recovery check, including connections pending at the cut. The document
must survive, the dock must show connected, and a new peer must own the
live video track. Frame counting starts again on that track after recovery.

| Local check | First | Repeat |
| --- | --- | --- |
| New frames before interruption, two colors | PASS 16 | PASS 16 |
| New frames after reconnect, minimum two | PASS 4 | PASS 3 |
| Both joins, publication, first frame, reconnect and stop via Grafana | PASS | PASS |

[Readback](../../tools/qa/tracing_flow/screen_media/screen_graph.py)
matches six distinct OTLP trace and terminal span IDs from HTTP 202 batches
against Tempo through Grafana. The successful viewer voice.reconnect must
contain a start and ready checkpoint and match the original user, session,
visit and issued lease. A reused join trace or missing checkpoint fails.
No credentials, trace payloads or durable test accounts are published.

These are short observations, not FPS measurements. Physical audio, server
restart, packaged clients, production, privacy audit and operator gates
remain outside this run. The full #662 acceptance remains open.
