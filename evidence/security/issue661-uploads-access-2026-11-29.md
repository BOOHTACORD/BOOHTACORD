# #661 uploads/access РІР‚вЂќ scoped acceptance

Base: `f008dc2e40300eb026b39767990bb79cf705b27e` (merged WS/session stage).

## Confirmed defect and correction

On unchanged master, both text and DM multipart uploads admitted before a successful HTTP logout still returned201 and created one metadata row after the remaining body arrived. The baseline used the actual API, private PostgreSQL and full production Caddy/TLS. After the correction both return404, create no metadata and release reserved space; the completed file is removed by the existing finalizer rollback.

The metadata INSERT now checks the exact authenticated session digest, expiry, idle lifetime and revocation together with the existing account/target ACL. The account and session are locked in account-before-session order, with PostgreSQL predicate rechecks after lock waits. Missing/mismatched principals fail closed. No new user rights, role exceptions, route, DTO, secret scope or production setting was introduced.

## Evidence recorded before CI

- Real PostgreSQL RED: unauthorized commits reproduced;16 forbidden state cases failed before the fix. GREEN plus actual row-lock race suite:32passed,0failed,0skipped.
- Actual HTTP logout checkpoint: text/DM404,0new rows,0reserved bytes, successful owned cleanup.
- Actual admission pilot: default2/account,16/global;10/account,200/source,5000/global rate limits; recovery after301.898seconds without a restart. All5000 admitted malformed requests returned400; the next request returned429. Own resources removed.
- Body/access pilot: inclusive25MB, chunked overflow413, interrupted cleanup; foreign-owner/target publication rejected, DM outsiders and administrator denied, valid peer allowed; PNG preview and active-content safe download; deleted-message and hard/readonly archive behavior preserved. Own resources removed.
- Actual timeout pilot: idle59.942seconds; hard maximum899.950seconds with59progress writes and15second maximum gap; both408, no cookies, no metadata/file/reservation leak, owned cleanup.
- Limited tmpfs pilot: two25MB reservations fill admissible space, peer receives507 with0new metadata; cancelling one lets the peer retry201. Own resources removed.

- Native storage race suite:170passed plus2existing alternate-environment skips; rerunning both affected packages with the configured alternate DB variable passes4tests, including both skipped cases. New commit/session suite itself passes32tests with0skips.
- Full native Contracts PASS:1932Python tests with28existing guarded skips; OpenAPI29tests and138public operations; workflow, traceability, generated maps and dependency checks PASS. The new strict privacy and five-archive fan-in tests pass without changing their collectors.

The source-bound full controller and exact-head hosted CI are mandatory merge gates. Their public report is `.out/uploads-access/report.json` in the new actual acceptance artifact. Physical device, media capacity and production deployment are outside this API-only packet. The broader #661 outage/fault checklist remains open.
