---
name: Defect report
about: Report a reproducible defect with scope, evidence and a next step
title: "defect: "
---

<!--
File one defect per issue. Use run IDs, artifact names, and digests.
Keep credentials, tokens, private messages, raw audio, and attachment
contents out of reports.
-->

## Current summary

Update this section after each attempt.

- **Status** NEW | INVESTIGATING | REPRODUCED | BLOCKED | FIXED-UNVERIFIED | VERIFIED
- **Reproduced** YES | NO | PARTIAL. Include the date and build tested.
- **Tested hypotheses** Record what each attempt established.
- **Next step** Give one concrete action and its owner.
- **Blocker** Name the device, account, environment, or evidence needed.

## Environment and identity

- **Platform and OS** Include the browser or device when relevant.
- **Client build** Record the version or build identifier.
- **App source SHA** Record the client source revision.
- **Server source SHA** Record the deployed server revision.
- **Environment** Record the pinned toolchain and runner versions.
- **Diagnostics** Link existing CI runs, artifacts, or reports.

## Behavior and reproduction

- **Observed behavior** Include run IDs or timestamps.
- **Expected behavior** Link the relevant requirement or specification.
- **Minimal steps** List the steps that reproduce the symptom.
- **Reproduction and native check** Record the exact commands and working directory.

## Scope and ownership

- **Scope** Identify the stateful area and its owner.
- Use isolated worktrees for parallel changes and rerun checks on the integrated SHA.

## Verification and evidence

- **Independent verifier** Name who reran the commands and link their result.
- **Result and limits** Identify the assertion, verification environment, and any open checks.
- **App and harness** Record each source SHA and confirm that the result matches the candidate.
- **Installed artifact** Record its identity, platform, delivery reference, and observed behavior.
- Record synthetic, runtime, release, and physical results independently.

## Attempt history

Append each attempt and preserve previous results.

### YYYY-MM-DD · Attempt

- **Result and evidence**
- **Update to the current summary**
