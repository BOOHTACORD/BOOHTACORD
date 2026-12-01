# #876 Web attempt owner

Base: accepted master 74f9361b3434ac054875ecd6e8cd997669c7191e, following #883 and #884.
Status: controlled regression/unit/build and registered runtime PASS; exact-head CI/merge PENDING.

One per-store owner owns admission, connection view, revocation and recovery
orchestration. Public fields are shallow read-only; SDK resource identity is
preserved. Existing entrypoints forward to the same runtime. Microphone and
screen policies remain independent.

Account-switch and disposal failures were reproduced before their fixes. Two
additional controlled SDK races were RED: an old disconnect completion cleared
a successor Room after Leave; competing disconnect prematurely settled IDLE
while Leave cleanup was pending. Exact-resource and LEAVING guards make both
PASS. No original assertion, retry/deadline/transfer/ACL policy was weakened.
Shared data covers ten admission sequences, two successor interleavings and two
in-flight recovery cancellations in the actual TS and Dart controllers.

Latest Web unit suite: 2180 PASS / 627 files, no skips; typecheck/build PASS.
Original recovery cancellation sequences also PASS against the preserved b85
production implementation. Native Contracts on the preceding candidate passed
1981 tests with 28 pre-existing environment-conditional skips; it is being
repeated on final source before commit.

The first full browser run used an outer loopback-only network namespace and
failed the existing encoder frame counter. Preserved original production failed
identically there (also with a dummy interface), while it passed on normal host
network. The registered screen-profile suite requires its normal media network;
subsequent runs use the project browser-only isolation option. All stages of
that subsequent run passed except one pre-existing conditional publisher/viewer
skip, correctly retained as BLOCKED. Final acceptance supplies dedicated local
SFU credentials rather than excluding that test.

Baseline PR #883 passed 29/29 CI after one diagnostic failed-jobs rerun on an
unchanged head. Its first WS/session media.py:42 failure remains recorded; no
cause or repair is inferred from the rerun.

No installed-release, physical-audio, Apple runtime, or deployment claim.

Final Contracts setup: concurrent Web/Flutter Python suites collided on their
fixed local guard port 4890 (seven Address-in-use errors only in Web); the native
suite passed. Web also correctly detected a stale signal-catalog producer hash
for the changed admission source. The owning generator refreshed that source
inventory; subsequent Web Contracts is sequential. No tests or ports changed.

## Final registered runtime and visual comparison

All nine covered registered features were selected: voice, idle_afk, auth, chat,
connection_status, screen, screen_metrics, support and telemetry. The owning
checker completed **29/29 PASS, zero skips**, including the full 2180-test Web
suite/typecheck/build, all component suites, 20/20 screen-profile cases with a
separate disposable SFU and authenticated API/LiveKit journeys at 1440/393.
Source stability is PASS. Report source:
`74f9361b3434ac054875ecd6e8cd997669c7191e worktree-sha256=413a2f3652f4a30c80f25e73f22765bf9654069c53cbf61affe3147caf8c6cee`.
Report SHA256: `6d7ebbb76ec00d0b0ac6e5ad689532c77609aec259bf4ec0df4d482c639c3363`.
The report stays REVIEW_REQUIRED as generated; these manual observations do not
rewrite its verdict or certify unrelated existing UI permutations.

All 35 applicable voice-interface/idle baseline captures were inspected at
source resolution and compared with final source: **32 byte-identical**; three
differences were spinner angle or focused/hover tooltip timing. The pending
states are deliberate scenario subjects, not golden readiness references. No new
layout difference was observed. Twelve additional final real-stack captures
(desktop/mobile connected, recovered, healthy media during app outage, deafen,
roster unavailable and explicit Leave) were inspected: names/statuses are readable,
listener/mute intent remains visible, deafen and Leave controls fit, recovered
synthetic screen content is present, and Leave returns explicit join actions.

Pre-existing fixture artifacts remain unapproved: the pathological 320x640 at
200% full-page denied-layout capture, unresolved synthetic avatar URLs in zoom
fixtures, and the separate melody JSON error in the idle-settings component
fixture. Their baseline behavior was preserved; this owner packet does not
certify/fix that broader layout/melody scope. Templates/CSS are unchanged.

At the registered-runtime checkpoint, all ten then-changed production sources
matched that tested checkout and the then-current normalized source review. Local runtime preceded the commit;
exact-source hosted CI and checked merge tree remain mandatory delivery gates.
No physical audibility, installed-release or Apple runtime result is inferred.

## Diagnostic media-context follow-up

Final review extended the existing successor cases to diagnostic ownership. Three
controlled actual-controller regressions were RED: delayed credential/connect
failure and an old VoiceSession shutdown cleared the successor's diagnostic
media context. The tests capture the same telemetry module instance as their
mocked VoiceSession constructor; an earlier reset-module oracle mismatch is
retained separately and is not claimed as product-failure proof.

The attempt now captures an opaque identity plus its account generation/binding, media ID, lease and flow. An additional helper regression was RED when a successor reused the same lease and flow identifiers; the private attempt token fences that case. A positive actual-session case preserves adoption of initially unknown verified response binding/installation.
API/SDK completion can bind or end correlation only while those identities match;
a private weak association attaches the ending capability to the exact admitted
ActiveVoiceSession. No new fields, signals, outcomes, retry/deadline/ACL or SDK
media operations are added. Normal current Leave still ends its own context.
All original assertions remain; all controlled regressions (20 focused cases) and full current suite
pass: **2183 tests / 628 files, zero skips**, typecheck/build PASS.

Validation scope: this follow-up changes diagnostic correlation only. The prior
29/29 registered receipt above remains bound to its original source; it is not
relabeled as a current follow-up runtime run. No template/control/Room transition
or Flutter production source changed. Controlled completion-order assertions,
current full suite/build, final native Contracts and exact-head hosted actual
runtime profiles are the follow-up gates. The source-only review now pins all
12 changed production files, separately from that older runtime receipt. CI and
merge are still pending for this amended Web head.
