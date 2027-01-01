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
files and the marker, then removes the empty directory. If upload,
installation or acknowledgement fails, retain the attempt for at least
seven days after the newest directory or file change. The first four
hours cover the 220-minute install job including upload retries. The
remaining time is for diagnosis. Neither window is an instruction to
reinstall or resume a different attempt.

Only expired directories with the exact transport name, private mode,
matching owner, marker and matching regular single-link archives qualify.
Legacy unmarked attempts, extra files, links and unknown ownership are
preserved. The command takes the existing installer lock without waiting,
then rechecks directory and file identities using an open directory
descriptor before unlinking the exact entries. There is no recursive
removal. It never removes installed releases, volumes or user uploads.

`python3 -m unittest tools.ops.delivery_staging.test_retention` models the
transport in a temporary directory, including readback failure and success.
It does not establish the deployment host's actual retention or disk use.
