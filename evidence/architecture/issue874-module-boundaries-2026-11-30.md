# #874 — cohesive module pilot

Baseline: `2cdd98754c325dfcb47755916970ce9c0b01edc6` (merged #873).
Scope: working instructions and one read-only requirements validator. No voice,
application, protocol, ACL, dependency, signing or deployment-policy change.

## Accepted method

[Policy](../../docs/development/module-boundaries.md), AGENTS, SKILL, START_AGENT
and structure.config now use responsibility/state/contract/lifecycle boundaries.
Size/file counts are diagnostic, without a replacement universal threshold.
Causal/reverse-reference search and executable composition-root orchestration
are allowed; native import/AST, security and all CI/evidence gates remain.
Specialized limits and vendor/generated provenance are unchanged.

The instruction/reference inventory found the old numeric rule in SKILL/config
and the blanket aggregate ban in AGENTS. No separate programmatic consumer of
the numeric config fields was found; CI maps consume only its pathname and
remain unchanged. Historical plans record their original task scope, not the
current engineering policy. Host skills outside this repository were not edited.

## Why this pilot is cohesive

`verify(root, legacy=None)` owns one ordered operation: mandatory text, local
references, revision/provenance, REQ/CAP coverage and the same manifest's decision
graph. Its source/decision helpers had no independent project consumers or
entrypoints; splitting those stages required crossing files to understand the
first failure and continuation. Their algorithms move into
[verify.py](../../tools/verify/spec_traceability/verify.py).

The [CLI](../../tools/verify/spec_traceability/run.py) and
[PowerShell entrypoint](../../tools/verify/spec_traceability/verify-spec-traceability.ps1)
remain separate process boundaries. Their Git blobs are unchanged. Existing
source/coverage/decision regressions and preflight tests are unchanged.
The [new process tests](../../tools/verify/spec_traceability/test_entrypoints.py)
were run against the baseline before moving implementation: exact report/exit,
invalid-provenance rejection, outside-root invocation and cwd restoration.
No new behavior was invented to manufacture a RED test for a pure refactor.

## Before/after preservation and measured path

- 27 original focused tests: PASS before changes. With two process-contract
  tests: 29 PASS before and after the move, including actual PowerShell execution.
- Six function ASTs match after normalizing only `decisions.validate` to its
  in-module name. Helpers and validation algorithms/failure order are preserved.
- Baseline/current outcomes match on 12 packets: valid, missing source, wrong
  original hash, missing backlog REQ, missing CAP, unresolved path/fragment,
  revision mismatch, ADR-header drift, active proposal, missing replacement and
  duplicate REQ. All 11 invalid packets remain rejected.
- The report for the real repository and the complete CLI stdout/stderr/exit
  match. Original SHA, 39 REQ and CAP-1…10 are unchanged.

Measured on the same real repository packet (revision `2026-11-30.1`, 39 ADRs):

| Metric | Baseline | Pilot |
| --- | ---: | ---: |
| Python files entered by the complete CLI | 4 | 2 |
| Cross-file function calls, one direction; returns excluded | 95 | 1 |
| Files along the PowerShell → CLI → validation path | 5 | 3 |

Before: PowerShell → run → verify → sources / decisions → sources.
After: PowerShell → run → verify, with named local validation stages.
The one retained Python crossing is the process-entrypoint → validator boundary.
These are input-dependent diagnostic counts, not a gate or performance claim.

To reproduce, use the baseline above and the candidate in separate clean Git
checkouts, then run this same profiler from each checkout. Compare stdout and
exit status as well; do not treat fewer crossings alone as behavior proof:

```python
import json
import os
from pathlib import Path
import runpy
import sys

root = Path.cwd().resolve()
sys.path.insert(0, str(root))
leaf = root / 'tools/verify/spec_traceability'
owned = {os.path.normcase(str(p.resolve())) for p in leaf.glob('*.py')
         if not p.name.startswith(('_', 'test_'))}
files = set()
crossings = 0

def profile(frame, event, arg):
    global crossings
    if event != 'call':
        return
    callee = os.path.normcase(frame.f_code.co_filename)
    if callee not in owned:
        return
    files.add(Path(callee).name)
    caller = os.path.normcase(frame.f_back.f_code.co_filename) if frame.f_back else ''
    if caller in owned and caller != callee:
        crossings += 1

sys.setprofile(profile)
try:
    runpy.run_module('tools.verify.spec_traceability.run', run_name='__main__')
finally:
    sys.setprofile(None)
    print(json.dumps({'cross_file_calls': crossings, 'files': sorted(files)}), file=sys.stderr)
```

## Native acceptance

- Windows Python 3.12.10: the 29 focused tests, including both real process
  entrypoints, and repository traceability: PASS.
- Linux Python 3.12.15 in a normal Git checkout: the same 29 tests: PASS.
  `python -m tools.ci.native.contracts`: exit 0; its Python discovery ran 1981
  tests with 28 existing conditional skips. The full command also passed
  dependency/migration, links, OpenAPI, workflow/SBOM, Compose and topology checks.
- `python -m tools.product_map generate --check` and
  `node tools/observability/flow_contract/generate.mjs --check`: PASS.
- Preflight retains conservative full-CI routing for the unknown bootstrap
  pathname; no selector/gate was narrowed. Client registry is N/A because no
  client source or registry changes. Dependencies/manifests/locks are unchanged.

Exact-head hosted CI is pending PR creation at this evidence snapshot. Its final
run and merge receipt belong in #874 and the PR. No physical/media/client-release
or production-deployment acceptance is claimed by this tooling pilot.
