# Production screen frame cadence and preview cleanup — 2026-12-19

Base revision: `44ed81a496ed29b4e880c4e91b5d74b152b7516a`. Candidate: the source change containing this record.

## Observations

- Production Web sender averaged 44.69 encoded FPS; the Windows Native viewer averaged 44.64 decoded FPS (about 40.4–46.6). No viewer frame drops or packet loss were measured in that correlated sample. The configured capture setting reported 60 FPS. Another paired Web sample measured 42.13 encoded FPS and 42.33 viewer-presented FPS.
- The capture setting did not measure the actual source frame cadence. The production publisher was on a separate device.
- Production preview reconciliation emitted 601 warnings during one monitored hour. There were 103 nonempty writer-owned generation directories with mode 0755, which the API's UID could not clean.

## Controlled local measurement

Two independent Chromium contexts, actual tab screen capture, synthetic changing 1920 × 1080 source, LiveKit 1.13.7, VP8, 8-second windows after 5-second warm-up. No production account or content was used.

| Source | Captured FPS | Encoded FPS | Decoded FPS | Presented FPS |
| --- | ---: | ---: | ---: | ---: |
| Base | 59.97 | 60.09 | 59.97 | 59.47 |
| Base with ideal/max profile constraint | 59.96 | 59.96 | 59.96 | 59.71 |
| Candidate | 60.02 | 59.90 | 60.03 | 59.53 |

Candidate receiver remained 1920 × 1080 with zero dropped frames and no sender quality-limitation reason. Local stock and adjusted profiles sustained 60 FPS, so the 42–45 production symptom remains unlocalized. Actual media-source frames are now reported separately from the configured capture setting, enabling a production stage comparison. The production retest remains NOT_RUN for this candidate.

## Preview regressions

Native Go preview tests exercise ENDING, terminal confirmation, lost acknowledgements and uncertain cleanup. A real BusyBox volume fixture verifies that the permission repair makes only expected UUID directories writable while preserving frame contents, modes, ownership and unrelated or symlinked paths. A production rollout and subsequent reconciliation remain NOT_RUN for this candidate.
