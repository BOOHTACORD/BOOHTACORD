"""Run bounded project-owned contract/traceability checks when applicable."""
from tools.ci.preflight.generated import check

CONTRACTS = ['pwsh', '-NoProfile', '-File', 'tools/verify/contracts/verify-contracts.ps1']
TRACEABILITY = ['pwsh', '-NoProfile', '-File', 'tools/verify/spec_traceability/verify-spec-traceability.ps1']


def requirements_changed(paths):
    prefixes = ('backlog/', 'docs/requirements/', 'docs/adr/', 'docs/specs/spec-voice-platform/',
                'tools/verify/spec_traceability/')
    return any(path.startswith(prefixes) or path in ('AGENTS.md', 'START_AGENT.md', 'PROJECT_MANIFEST.md')
               for path in paths)


def checks(root, paths):
    result = {name: {'status': 'N/A', 'command': command, 'reason': 'Not applicable to this diff.'}
              for name, command in [('contracts', CONTRACTS), ('traceability', TRACEABILITY)]}
    if any(path.startswith('contracts/') for path in paths):
        result['contracts'] = check(root, CONTRACTS, timeout=45)
    if requirements_changed(paths):
        result['traceability'] = check(root, TRACEABILITY, timeout=45)
    return result
