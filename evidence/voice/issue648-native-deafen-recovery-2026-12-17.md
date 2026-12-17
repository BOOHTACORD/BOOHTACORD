# Issue #648 — native deafen acknowledgement before recovery readiness

Date: 2026-12-17. Base `c983554e9aafdeaaa83692095e5ef894c546b462`.

## Physical Windows / Web regression

An isolated Windows 11 host ran the shipping Flutter main entrypoint in a
debug build with QA-only scoped storage and the owned TLS authority. A separate
headed Chromium context ran the production Web bundle. The only server was an
owned loopback Go/PostgreSQL/Redis/LiveKit stack. Both clients selected the
physical Logitech PRO X Wireless microphone and output. The browser observed
the actual hardware getUserMedia label. No raw microphone PCM was persisted.

Before the fix, the two-client pair passed the 120.093-second API fault and
transmitted microphone RTP both ways. During the SFU-only recovery the Windows
Room and voice lease had already recovered when the `deafened && microphoneMuted`
assertion failed. The native failure capture 350 ms later showed both controls
red. This established a transient completion-order defect, without establishing
audible leakage. The baseline screenshot during reconnection showed the
cleared controls. The original FAIL is retained, including runtime receipt
SHA-256 `e1c452ee87596c012acafa3691e0ed960ff9eabf4b5b8cd9a51604109d6c6e51`.

Flutter now retains the mute/deafen intent during the recovery interval, applies
remote deafen and awaits the new lease's existing deafen operation before
listener readiness. A five-second bound lets failed updates follow the normal
recovery retry path. Explicit cancellation fences late acknowledgement. The
existing screen-audio exception is retained. Web code and wire contracts are
unchanged.

Three focused tests held the acknowledgement, rejected it, and performed
explicit Leave while pending. The original completion-order assertion failed
on the base and the corrected focused suite passed. The native recovery
scenario/receipt now requires retained deafen and retained mute after undeafen.

## Corrected physical pair

The actual corrected native application and the Web application completed all
three owned faults with fresh roster, original channel, retained mute/deafen,
and physical microphone RTP before and after the matrix.

| Fault | Measured seconds | Windows room and lease |
| --- | ---: | --- |
| API only | 120.093 | Both retained |
| LiveKit only | 120.093 | Both renewed |
| API + LiveKit | 120.110 | Both renewed |

RTP progression over each eight-second physical microphone observation:

| Direction | Before faults (packet delta) | After faults (packet delta) |
| --- | ---: | ---: |
| Windows → Web | 47 | 47 |
| Web → Windows | 41 | 40 |

Explicit undeafen left the microphone muted, and explicit Leave ended the voice
session. Windows remained out of the room for ten seconds. The Web page also
returned to its prejoin state. Runtime source stability and exact owned
resource cleanup passed. The fixed screenshot shows both red controls during
SFU recovery and a green voice dock with both participants after recovery.

- Runtime receipt SHA-256 `d8803c1b6f49f924f60cf011e3abaeea3a7611787ba4cae270daa8fec7823858`.
- Windows aggregate receipt `c9220897b5f03b8f9846a96e9f5561fdb241a730d2971e91f68606fab319fd60`.
- Web aggregate receipt `f4cda8800a0ceef0b6f919b03f2ad119402ad7ea7e0dc12db0a9470faf2053fa`.
- Candidate working-source fingerprint `183c1f8a66aaf74c33ce262917b2f642b2bdb5661d3753faa372bd864453609d`.
- Windows Dart kernel SHA-256 `c47e53264f19c467669c10da03419303c5bd962aba8bd308e1b65d9befbb2360`.
- Product-file and 38 Web-asset hashes receipt
  `4395616d63b2e459bc1db4df91aee3247ec2ad3e10b531dc0e53197234dd00b3`.

Human audibility and controlled acoustic stimulus were NOT_RUN because no
operator was present. A single physical PC with two actual clients establishes
hardware endpoint selection and RTP, with independent-device acceptance,
signed installed release, Apple/Android physical devices, production restart
and deployed telemetry still open. Issue #648 remains open for those criteria.
