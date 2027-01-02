# Web draft receipts for channels and direct messages

2027-01-02 · #1071 · historical #69 · IMP-07 · owner Web chat

## Scope and result

PASS for the Web checks below. The candidate consists of this change's
`clients/web/src/conversation` files and local feature registration on
`1e1b1db8cc7ad43cd0c4268d8bee31b03b9c5614`. No client installation,
physical devices, deployment or release decision is covered.

When the user sent a message in A, visited B and returned to A before
HTTP 201, the editor still displayed the sent content after success.
Leaving again wrote the stale draft back. Recreating the editor by
switching between a channel and a DM also reproduced it. The comparison
against the original editor generation failed after navigation.

A successful send or matching retry now notifies mounted editors of the
acknowledged in-memory revision. Revisions are unique across conversations
and logout. Only the exact displayed revision can be cleared. A pending
upload, a new prepared attachment, a cancelled reply, a later edit or a
different session keeps its own state. The notification carries only a
number. The API, persistence and access policies did not change.

## Deterministic regression checks

Windows, Node 24.18.0, Chromium 153.0.8010.12. Run in `clients/web` with
the locked dependencies.

```sh
npm test -- src/conversation/draft_receipt.spec.ts src/conversation/draft_memory.spec.ts \
  src/conversation/draft_epoch.spec.ts src/conversation/composer_scope.spec.ts \
  src/conversation/use_scoped_send.spec.ts src/conversation/text_retry_scope.spec.ts \
  src/conversation/delivery_uncertainty/ src/conversation/upload_queue/
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
```

10 of 18 new tests failed on the parent. All 18 and 29 adjacent tests passed
after the change. Type checking passed. Two Chromium tabs on the same origin
with controlled HTTP and WebSocket responses reproduced all four regressions
on the parent and passed the same four checks on the candidate. Another 19
positive checks passed on both. These covered replies, mentions, prepared
upload IDs, cancellation, upload retry, reload, logout, switching accounts
and a late receipt from the original account. The test markers were absent
from localStorage and sessionStorage.

## Two tabs with the local Go API and PostgreSQL

PASS at 08:33 UTC. Linux, Node 24.18.0, Chromium 153.0.8010.12, 1440 × 900.
Use `tools.qa.local_features.stack.Stack` on loopback with two TEXT channels
and two DMs. Use independent synthetic accounts for the sender and peers.
Open a second tab in the sender's browser context. Bind the Web build to
`https://localhost:4810`. Use the project test PNG. Mask editor and log
contents in captures. Repeat for both kinds of conversation in one run.

1. Hold only the response to POST messages in the sending tab using
   Playwright route.fetch and route.fulfill. Verify 201 from the API and
   delivery to the peer and second tab before returning the response.
   Navigate A → B → A within each kind and through the other kind. The
   original draft was visible before the receipt. Each of four passes
   emitted one POST, showed one row and cleared the sent revision even
   after revisiting A. B and the second tab kept their independent drafts.
2. Start the API with a 64 MiB disposable attachment tmpfs, below the
   2 GiB free-space floor. Paste the PNG into TEXT in one tab and DM in
   the other. Both uploads returned 507. Sending was disabled. The error
   and manual retry were visible. Restart just the fixture API with the
   normal 4 GiB tmpfs before retrying. Both retries sent the same bytes
   and received 201. Each prepared attachment survived A → B → A, appeared
   only in A and supplied the exact ID in the message request. Both sends
   succeeded and cleared the associated drafts.
3. Hold the real upload response at HTTP 201 via Chromium Fetch interception.
   During the pending upload the send button was disabled and Enter triggered
   zero message requests. Visit B and release the response. Both drafts
   retained their text and neither included the cancelled attachment.
4. Sign out from one tab and confirm both tabs reach login. Sign back in
   with the same account. All eight editors across both tabs were empty.
   The fixture services were removed at the end of the run.

An earlier byte check could not read multipart data via Playwright
postDataBuffer. The successful run compared the files in FormData byte
for byte and verified the IDs issued by the server.

Local SHA-256 identifiers for the two-tab run

- Web dist/index.html `0c26e4ad90ee69e8315e3d2f6f0209af219bdbac430469811be90c4366860faf`
- API image `734e0300422872b3b636b6fff6822f9ba0ca8f8f696b52e79efba2cae90c53ec`

The same run passed again at 08:38 UTC with both sender tabs at 393 × 852
after fixture setup. At both widths the 507 message, retry and remove
controls fit inside the composer. The reason is repeated in the error
summary and the attachment row. The narrow UI wraps it onto multiple
lines. Before and after the change the desktop DM editor showed the
prepared file, reply, mention and send control. Masked text is checked
by browser assertions. The narrow viewport is Web only.

## Registered Web acceptance

```sh
./tools/qa/local_features/check.sh --platform web --base 1e1b1db8cc7ad43cd0c4268d8bee31b03b9c5614 --real-stack \
  --feature auth --feature chat --feature connection_status --feature idle_afk --feature screen --feature voice
```

With a dedicated loopback LiveKit fixture, 29/29 stages passed including
source stability, 2948 unit tests, build, 1301 browser tests and the local
API at 1440 and 393 CSS px. The worktree SHA-256 before and after was
`efb448a8f63ea998529817838c21617c4264f33317f7af758a1653af618cc8ca`.
All five source, test and registry files matched the Windows checkout.
The generated status was REVIEW_REQUIRED. Selected full-size captures
showed separate login fields, visible history selection and edit controls,
both voice join choices, a listener preview and a recovered synthetic stream
with a stale metrics notice. The AFK timeout was disabled without a channel.
These checks do not measure physical media quality.
