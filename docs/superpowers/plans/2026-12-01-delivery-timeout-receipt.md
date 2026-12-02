# Delivery Timeout Receipt Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to execute this plan. Steps use checkbox syntax.

**Goal:** Preserve the validated failed delivery phase when subprocess cleanup extends its measured duration beyond the command timeout.

**Architecture:** Keep `Phases` and its actual execution limits unchanged. Permit a finite elapsed duration up to one hour in the public receipt, which exceeds the 50-minute job limit while retaining bounded validation.

**Tech Stack:** Python unittest, GitHub Actions delivery controller.

### Task 1: Preserve bounded timeout diagnostics

**Files:**
- Create: `tools/release/delivery/test_receipt_timeout.py`
- Modify: `tools/release/delivery/receipt.py`

- [x] Add a failure fixture with `transfer_bundle` elapsed `1800.01` and assert that the receipt retains its timeout phase while `remote_completion` remains `UNKNOWN`.
- [x] Assert that negative, nonfinite, boolean and over-one-hour durations are rejected.
- [x] Run `python -m unittest tools.release.delivery.test_receipt_timeout` and verify the timeout regression fails before the fix.
- [x] Define `MAX_RECORDED_PHASE_SECONDS = 3600` in `receipt.py` and apply it to the existing finite duration check; do not extend any command timeout.
- [x] Run `python -m unittest tools.release.delivery.test_receipt_timeout tools.release.delivery.test_receipt tools.release.delivery.test_phases` and verify all tests pass.
- [ ] Before any commit, complete the repository CI preflight and mandatory checks against the target base; inspect and stage only these files and this plan.

### Task 2: Observe the current phase without command data

**Files:**
- Create: `tools/release/delivery/test_phase_progress.py`
- Modify: `tools/release/delivery/phases.py`

- [x] Add a test that captures the message observed before a timeout and checks it contains only the validated phase name, and a negative test for invalid names.
- [x] Run `python -m unittest tools.release.delivery.test_phase_progress` and observe the missing progress message fail the test.
- [x] After phase order validation, execute `print('Delivery phase: ' + name, flush=True)` before the command starts.
- [x] Run the focused receipt, phase and transfer tests in Linux; all 25 pass.

### Task 3: Preserve transport fixture bytes on Windows

**Files:**
- Modify: `tools/release/delivery/test_transfer.py`

- [x] Reproduce the checksum-fixture failure on Windows against the existing base.
- [x] Pass `newline='\n'` to the fixture's `write_text` call, matching the required transport format on every platform.
- [x] Run the focused receipt, phase and transfer tests on Windows and Linux; all 25 pass on each platform.
