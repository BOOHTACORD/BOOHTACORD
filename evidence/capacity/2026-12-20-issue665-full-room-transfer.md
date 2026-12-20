# #665 — PostgreSQL transfer when the destination is full

Date 2026-12-20. The test was restored from commit
`284c07d16f33aaa19990910ce360361451072616` and run on master
`77a73a141f314134d3b2dd5608b817ae3fd1921e`, plus the one test
file with blob `7600d567facd4417e4086d8805e30201e159bdc4`.
Before adding this record, the tested tree was
`bac08727a5e560697ddf0032d3174ff588278b7f`.

The disposable PostgreSQL 17.6 Alpine container used synthetic accounts and
loopback access. In the real database, the full destination rejected the
transfer with ErrVoiceRoomFull. The original source lease remained active.
After one destination seat was released, retry succeeded, the destination
returned to capacity, and the original lease was revoked with TRANSFER.
The actor had exactly one current active lease.

From `backend`, with the local disposable database URL configured:

```shell
go test ./internal/voice/acquire_voice_lease/postgres -run '^TestTransferToFullRoomRejectedThenSucceedsAfterSeatFrees$' -count=1 -v
```

Result PASS in 1.04 seconds, package exit 0. The owned container was removed
and the exact container-name query returned no result.

This evidence covers the transactional limit and retry only. The remaining
capacity campaign, local mixed-media L10 current-version failure, physical
media quality, and production/release acceptance remain open.
