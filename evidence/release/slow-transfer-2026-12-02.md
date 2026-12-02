# Production delivery transfer budget

- Context: production delivery [run 46919293403](https://github.com/BOOHTACORD/BOOHTACORD/actions/runs/46919293403) timed out in `transfer_bundle`
  after 30 minutes. Approximately 42 MB arrived; the installer did not start.
- Change: keep delivery and job deadlines finite, allowing 180 minutes for the
  artifact transfer and 220 minutes for the whole installer job. Preserve the
  existing installation, readback, provenance, signature and queue boundaries.
- Focused regression: 34 delivery and workflow tests passed on Windows; the
  timeout regression was observed failing before the change.
- Native contracts on Linux: PASS; 1,992 Python tests, including 28 skipped
  platform-specific cases, and the downstream contract checks completed.
- Production delivery with these deadlines: NOT_RUN; this change is not deployed.
