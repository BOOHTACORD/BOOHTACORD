# Interrupted delivery transport

From a trusted checkout on the Linux deployment host, first review the
existing host policy for `/tmp`, including `systemd-tmpfiles --cat-config`
and the cleanup timer. Do not combine a shorter host lifetime with resumable
delivery. The tool does not change host configuration or install a timer.

Run `python3 -m tools.ops.delivery_staging.retention --owner-uid UID`
with the numeric UID of the unprivileged delivery account. The default
report is read-only. It lists age in seconds, logical bytes and decision
per attempt, without the nonce, filenames or file contents. Unsafe or
inaccessible entries may have unknown sizes. Review the report before
passing `--apply` under the normal host maintenance approval.

The controller creates a private transport directory with an empty
revision-bound marker. A successful readback removes the two transport
files and the marker, then removes the empty directory. If the reply is
lost in transit, the host may already have removed the files. A missing
directory cannot establish installation success. After a failed upload,
install or readback, retain remaining transport files for at least seven
days after the newest directory or file change. The first four
hours cover the 220-minute install job including upload retries. The
remaining time is for diagnosis. Neither window is an instruction to
reinstall or resume a different attempt.

Only expired directories with the exact transport name, private mode,
matching owner, marker and matching regular single-link archives qualify.
Legacy unmarked attempts, extra files, links and unknown ownership are
preserved. The command takes the existing installer lock without waiting,
then rechecks the directory name, ownership, permissions and all remaining
file identities before each unlink. The marker goes last. The directory
must still match the open descriptor and be empty before removal. Cleanup
does not recurse into other directories, installed releases or user data.

The installer lock does not exclude an independent writer. Confirm there
is no transfer or other writer on the expired attempt before applying.
Checks and filesystem changes are separate operations. A writer can race
the last check. On `changed` or `inaccessible_or_changed`, earlier files
may already have been removed. Inspect again before any further action.

Run both test modules from the checkout root on Linux.

```sh
python3 -m unittest tools.ops.delivery_staging.test_retention \
  tools.ops.delivery_staging.test_cleanup_races
```

These tests use temporary files and establish no host retention or disk use.
