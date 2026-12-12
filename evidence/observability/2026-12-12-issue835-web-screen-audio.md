# Web screen audio through deafen

Issue #835 and the Web screen-audio criterion of #786. Source baseline
`88f0f9d1e46b74dba7508ae884a5f9ef95087889`. The isolated stack uses two distinct signed-in Chromium
contexts, the Go API, PostgreSQL and LiveKit. Only the publisher's OS picker
is substituted. The fixture generates a moving canvas and a 440 Hz tone.
Both clients join without microphones.

The receiver sees decoded video and an attached, playing screen-audio
element. The Web dock toggles deafen on and off on the same voice lease.
Both updates return HTTP 204. Positive packet and audio-energy deltas on
the actual attached receiver track prove the tone remains present before,
during and after deafen. The playback element stays unmuted in all three
phases. The selected stream's mute control mutes its output while packets
and energy keep arriving. Unmute restores its playback state, and stopping
the share ends both sender tracks.

The 18 focused Web tests and the owned Chromium/LiveKit journey passed.
Run `python -u -m tools.qa.tracing_flow.screen_audio_independence.flow`
using the [owned stack](../../tools/qa/tracing_flow/README.md).
OS capture support, physical playback, packaged clients, deployed Grafana
and mobile acceptance require their own observations.
