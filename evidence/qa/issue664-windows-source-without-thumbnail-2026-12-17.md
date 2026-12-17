# Issue #664 — Windows source selection without a thumbnail

Date 2026-12-17. Base `bd741a5f55d447e26d0d8da9a6c890df8e9b26a7`.

A single physical Windows PC ran the normal Flutter product entrypoint in a
debug build with isolated QA storage and TLS. A distinct headed Chromium
context used the production Web bundle. The server was an owned local
Go/PostgreSQL/Redis/LiveKit stack. The only capture source selected was a
deliberately created window showing a moving shape, large text and frame clock.

## Before

The earlier physical run selected `BOOHTACORD QA Pattern` but the Start button
remained disabled after the thumbnail wait. `thumbnail_bytes` was zero and no
JPEG dimensions were available. A diagnostic call using the exact same source
ID and known logical size successfully published it. This demonstrated a
picker failure. The original runtime receipt SHA-256 is
`d97b5f860a83fdb0eb4de87b3461b434b01b80311311aa39a01b70177cbdfa9a`.

A focused Windows widget regression reproduced the disabled button after
explicitly selecting a source with no thumbnail. The corrected test passed.
The updated picker accepts the source. When neither selection nor track
settings provide dimensions, Windows measures the first frame from the exact
captured track using a temporary renderer before publish. The renderer is
released on completion or timeout. Missing geometry ends the attempt without
publishing, and cancellation fences a late frame. macOS confirmation and the
other platform paths retain their existing handling.

## Corrected physical pair

| Observation | Result |
| --- | --- |
| Actual selected source | `BOOHTACORD QA Pattern` |
| Thumbnail bytes / JPEG dimensions | 0 / unavailable |
| Ordinary Start button | Enabled and pressed |
| Capture geometry retained | 1442×858 physical pixels |
| Requested profile / encoding scale | P1080_30 / 1.0 |
| New Web video playback frames | 279 in approximately 10 seconds |
| Web frame callbacks | 279 |
| Web decoded dimensions | 360×214, low layer |
| Stop, removal at viewer and leave | PASS |

The source window's requested logical bounds were 960×540. The application
observed and retained the physical geometry from a captured frame. The
source-resolution Web screenshot shows the owned window,
four color bands, moving shape and clock text. Both participants were connected
through the same physical host. Source stability passed, and independent Docker
owner-label checks found zero containers, networks, volumes or images.

- Runtime receipt SHA-256 `8dfdc5a03ff659c41ae452fed0195ceb2e80400c91d844acc0ed2a8a91c11785`.
- Native receipt SHA-256 `ccf3da326eae238a0b673f7ac88e57c9083e2e18f7a6674849aff7280a168f35`.
- Web receipt SHA-256 `1af5a0ed41ce0ee61c1dd3045abb02a2298a10d6acb7dd2f599caebf3aeefd46`.
- Web screenshot SHA-256 `34447e2537ecaf2fd08cf7c77fa99c6848d378449752a13b43cd1c0bf7b466dc`.
- Worktree source fingerprint `0f941886bf8c762af08c466a7f9edcf08c982c6e148231de730a82b9f5ba1b9e`.
- Windows Dart kernel SHA-256 `7dd97b80bae37b265fdab133be347ad9cb11b6f374736c6415dd8adf451bffbe`.
- Windows executable SHA-256 `f4fd8c5e128a680ed3df46617dc82691c76c284aaf22b59589d338f3297aed61`.
- Web index SHA-256 `b2345fae1df0506c0159ef75bfa797ab633bfddcf5fa5a2891da580a70ab3ff3`.

The product file hashes used for this run were:

| File in `clients/flutter/lib/src/features/screen/` | SHA-256 |
| --- | --- |
| `capture/confirmed_dimensions.dart` | `6492ec654848ccef8eb131e5b9e8e33c6ec43264658861ac18536ae4a4d6d17b` |
| `capture/windows_frame_dimensions.dart` | `e8ab12991f002860957c6d08146e9f739a1019150be52954fd4f755eceec345c` |
| `lifecycle/publish_capture.dart` | `09737b90a816be08cfea977bad37109374777174ccfb0f17bc3f202241876f86` |
| `setup/open_dialog/body.dart` | `326f035e1dd54228429d05f9513de363b2d838e7d8f5076ac6cd02b2deca0da1` |

The source selection regression is accepted at this candidate. This is a
single physical host and video-only sample. System audio, human perception,
independent hardware pairs, the complete resolution/FPS matrix, Android and
Apple lifecycle, signed installed release, and production remain open under
the full #664 criteria.
