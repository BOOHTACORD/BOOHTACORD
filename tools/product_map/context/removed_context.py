"""Build the scenario-context result with Git-proven removed runtime paths (issue #875)."""
import json

from tools.ci.preflight.inventory import git
from tools.product_map.catalog.curated import load_curated_catalog
from tools.product_map.context.check_commands import targeted_commands
from tools.product_map.context.projection import project_scenario_context
from tools.product_map.context.removed_paths import removed_runtime_paths
from tools.product_map.context.source_state import SourceStateUnstable, capture
from tools.verify.client_parity.policy import validate


def build_cli_context(root, registry_path, args):
    """Project the context after proving which old runtime paths were removed.

    The source state is captured before any input loads; removed runtime paths
    are proven against the exact merge base and waived only in those inputs.
    The projection call stays unchanged, and drift between the two captures
    raises SourceStateUnstable instead of emitting unverified data.
    """
    if bool(args.feature) == bool(args.path):
        raise ValueError('select exactly one of --feature or --path')
    if args.path and not args.base:
        raise ValueError('--base is required with --path')
    base = args.base or git(root, 'rev-parse', 'HEAD').decode('ascii').strip()
    state = capture(root, base)
    removed = removed_runtime_paths(root, state)
    registry = json.loads(registry_path.read_text(encoding='utf-8'))
    validate(registry, root, removed_paths=removed)
    curated = load_curated_catalog(root, registry, removed_paths=removed)
    result = project_scenario_context(root, registry, curated, feature=args.feature,
                                      paths=args.path, base=base)
    if result['source_state'] != state:
        raise SourceStateUnstable('source state changed while the scenario context was built')
    result['removed_runtime_paths'] = list(removed)
    result['gaps'] += [f'removed tracked runtime path: {path}' for path in removed]
    removed_tests = set(removed).intersection(result['applicable_tests'])
    if removed_tests:
        result['targeted_commands'] = targeted_commands(
            path for path in result['applicable_tests'] if path not in removed_tests)
    return result
