# ADR-034: Project manifesto authority

Requirements-Status: accepted
Status: accepted by the owner's explicit instruction on 2026-12-02.
Date: 2026-12-02.

## Decision

Use root [PROJECT_MANIFEST.md](../../PROJECT_MANIFEST.md), revision 1.0, as the
single highest normative document within BOOHTACORD. The owner approved this
direction and explicitly requested an agent-readable manifesto and publication
in the repository on 2026-12-02. This decision records that instruction; it does
not infer approval from agent-authored code, a document status or passing CI.

Read the manifesto first, then [current requirements](../requirements/current.md),
applicable accepted ADR and domain machine contracts. The requirements packet
remains the evolving catalogue of approved product scope. Implementation,
build/release records and source-bound evidence establish observed facts at
their own level; they do not amend normative rules.

## Narrow replacement and preserved history

Partially supersedes [ADR-033](ADR-033-repository-requirements-authority.md)
only where it places current requirements first in the source-precedence chain.
The manifesto now precedes that chain. Preserve all remaining ADR-033 decisions:
the unchanged original brief and hash, 39 REQ IDs, CAP-1 through CAP-10,
repository-contained amendments, decision replacement history, accepted product
exceptions and independent physical/release/runtime gates.

The [requirements manifest](../requirements/manifest.json) registers the root
document among mandatory texts and records this reciprocal partial replacement.
Its existing schema and validator remain applicable. The dated reconciliation
and historical evidence are not rewritten to imply a new acceptance result.

## Immutability and ordinary work

An approved manifesto revision is immutable in ordinary implementation work.
Agents and subordinate documents cannot grant themselves an exception or adopt
a replacement. Only an explicit owner decision can adopt a new revision, with
the previous revision and the reason for replacement preserved in history.

This is a normative authority rule, not a claim that Git or this change makes
the file technically tamper-proof. Existing repository merge and CI requirements
remain in force. Routine fixes within approved scope continue under existing
authorization; they do not require a manifesto revision or repeated permission.

The validator checks availability, links, revision consistency, provenance,
stable IDs and ADR relationships. Its PASS is not semantic approval, platform
acceptance or evidence that a running deployment matches the repository.
