# #835 — Client update catalog validation recovery

Date 2026-12-17. Source baseline `be0fac57ebc9fb220575263a2adf5c9951bdd75b`.

## Reproduction on the actual API

The update catalog loader retained the last valid snapshot when a reload failed, as specified by ADR-016. A subsequent validation of identical accepted bytes returned before notifying the existing observer. The private validity gauge therefore remained zero and the last successful validation timestamp was stale even after restoring the valid file.

An isolated API used the actual checked-in catalog bytes at revision 49, mounted read-only from a disposable fixture. Its existing ten-second reload loop and public update policy route were exercised. Only aggregate private Prometheus metrics and the SHA-256 of the public policy response were compared. No release artifact was published, no real signing or deployment credentials used.

| Phase | Baseline | Candidate |
| --- | --- | --- |
| Initial valid catalog | valid=1, revision=49, success=1 | same |
| Invalid bytes | valid=0, revision=49, failure=1, last success unchanged | same |
| Identical accepted bytes restored for 23 seconds | valid=0, success=1, last success unchanged | valid=1, success=3, last success advanced |
| Valid higher revision 50 as control | valid=1, new revision and timestamp | same |
| Public policy through invalid/recovered same revision | Identical response | Identical response |

The higher revision control proved the existing reload loop continued processing in the baseline. Baseline runtime FAIL SHA-256 `b07144d32b110198ea56c1f3ae0eadfff911fd224bc56f6dd51aa9470bdc653d`. Baseline source worktree SHA-256 `98eee11a5c5fd61df8b9aedd71452e605ffe6e53cbda5f9869e975aee59f891b` includes the failing regression test only. Candidate runtime PASS SHA-256 `ce7aedc5ffc75aa53fa2b2c8cdbb70dc28749dcd5d674d7601e3121841ab1fff`, candidate worktree SHA-256 `eb8169b582bee32fb7a914d1127f729ce93efe9673a04621495419a974717fcd`. Both source stability and exact owned cleanup passed. Four types of Docker resource independently checked absent for each owner.

## Correction

The store now serializes validations and observer outcomes while readers retain the existing snapshot behavior. Successful validation of identical accepted bytes records success, refreshes the timestamp and resets the validity gauge. Same-revision different bytes, older revisions and malformed catalogs remain rejected. No public client update policy, selector, validation rule or distribution state changed. The private metric consumer semantics are documented in the existing client update architecture guide.

The focused `TestIdenticalCatalogRecoveryRestoresObserverState` failed before the patch and now passes using the actual private HTTP metrics recorder. Catalog and HTTP metrics Go packages and catalog race tests passed on Linux with Go 1.26.4. Catalog, product-map and flow-contract generated state checks passed. Production readback remains NOT_RUN and physical release acceptance remains separate.
