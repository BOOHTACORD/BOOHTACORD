# Bootstrap packet

Read [PROJECT_MANIFEST.md](PROJECT_MANIFEST.md) first, then [current requirements](docs/requirements/current.md), the [module-boundary policy](docs/development/module-boundaries.md), applicable accepted ADR and native contract. Work on the next dependency-ready task from `backlog/tasks.yaml`; avoid parallel edits to shared state ownership. Trace the causal chain and reverse consumers, then keep the diff focused. Behavior changes start with a failing targeted test; structural changes start with the existing baseline and preserved public contracts. The unchanged original and accepted amendments are in the repository; no personal file is required. Do not read the entire evidence archive as bootstrap. Scope, implementation, build, release and runtime acceptance are distinct.

The release gates remain mandatory; this documentation migration does not mark them passed:

1. POC-01 proves real game capture and audio with simultaneous voice on physical Windows and macOS machines.
2. POC-02 fixes supported browser/OS and video-profile claims from measurements.
3. POC-03 proves media admission and token replay resistance.
4. Feature work and end-to-end validation proceed only against the versioned contracts.
5. Capacity, security and deployment gates need evidence, not a green linter or a mocked demo.

Stop and record `BLOCKED` when an unknown depends on real hardware, owner-owned production inputs, network provisioning or a decision that changes product scope. Do not invent an answer.
