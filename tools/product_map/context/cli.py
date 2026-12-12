"""Thin CLI wiring for the read-only scenario-context projection (issue #875)."""
import json
from subprocess import CalledProcessError

from tools.product_map.context.issue_brief import read_issue_brief
from tools.product_map.context.removed_context import build_cli_context
from tools.product_map.context.source_state import SourceStateUnstable


def add_context_parser(sub):
    context = sub.add_parser('scenario-context', help='read-only scenario context projection')
    scope = context.add_mutually_exclusive_group(required=True)
    scope.add_argument('--feature', help='registered feature ID')
    scope.add_argument('--path', action='append',
                       help='exact repo-relative path; repeatable; requires --base')
    context.add_argument('--base', help='exact base commit SHA')
    context.add_argument('--format', choices=('json', 'markdown'), default='json')
    context.add_argument('--issue-file', metavar='PATH',
                         help='optional local UTF-8 issue brief file')


def _joined(values, empty='none registered'):
    return ', '.join(values) if values else empty


def _markdown(result):
    state = result['source_state']
    lines = [f"# Scenario context ({result['coverage']})", '',
             f"- Mode: {result['mode']}",
             f"- HEAD: {state['head']}",
             f"- Base: {state['base_commit']}",
             f"- Merge-base: {state['merge_base']}",
             f"- Fingerprint: {state['fingerprint']}",
             f"- Observed paths: {len(result['observed_paths'])}"]
    if result['requested_feature']:
        lines.append(f"- Feature: {result['requested_feature']}")
    if result['requested_paths']:
        lines.append(f"- Requested paths: {_joined(result['requested_paths'])}")
    for feature in result['features']:
        lines += ['', f"## Feature {feature['id']}: {feature['title']}",
                  f"- Registry groups: {_joined(feature['registry_groups'])}",
                  '- Entrypoints: ' + '; '.join(f'{name}={path}'
                                                for name, path in sorted(feature['entrypoints'].items())),
                  f"- Native targets: {_joined(feature['native_targets'])}",
                  f"- Tests: {_joined(feature['tests'])}",
                  f"- Direct dependencies: {_joined(feature['direct_dependencies'])}",
                  f"- Reverse dependencies: {_joined(feature['reverse_dependencies'])}"]
        for title, components in (('Components', feature['components']),
                                  ('Dependency components', feature['dependency_components'])):
            if components:
                lines.append(f'- **{title}**')
                lines += [f"  - {item['id']} ({_joined(item['paths'])})" for item in components]
        scenario = feature.get('scenario_context')
        if scenario:
            lines += ['', '### Scenario context', '- Requirement IDs:']
            lines += [f'  - {identifier}' for identifier in scenario.get('requirement_ids', [])]
            lines.append('- Decisions (ADR):')
            lines += [f'  - [{reference}]({reference})'
                      for reference in scenario.get('decision_paths', [])]
            lines.append('- Contracts:')
            lines += [f'  - [{reference}]({reference})'
                      for reference in scenario.get('contract_paths', [])]
            lines.append('- State flow (ordered):')
            lines += [f'  {number}. {step}'
                      for number, step in enumerate(scenario.get('state_flow', []), 1)]
            lines.append('- Historical evidence (not current gate results):')
            lines += [f'  - [{reference}]({reference})'
                      for reference in scenario.get('evidence_paths', [])]
    impact, selection = result['impact'], result['gates']
    lines += ['', '## Impact',
              f"- Direct features: {_joined(impact['direct_features'])}",
              f"- Dependent features: {_joined(impact['dependent_features'])}",
              f"- Unclassified runtime paths: {_joined(impact['unclassified_runtime_paths'])}",
              f"- Applicable tests: {_joined(result['applicable_tests'])}",
              '', '## Gates',
              f"- CI gates: {_joined(selection['gates'])}",
              f"- Uncertain routing: {selection['uncertain']}",
              f"- Server release impact: {selection['server_release_impact']}",
              f"- Native release impact: {selection['native_release_impact']}",
              '- Acceptance profiles: ' + _joined(result['actual_acceptance']['profiles'])]
    acceptance = result['actual_acceptance']
    if 'release_required' in acceptance:
        lines += ['- Release-required checks (awaiting verification): '
                  + _joined(acceptance['release_required'])]
    if 'physical_required' in acceptance:
        lines += ['- Physical-required checks (awaiting verification): '
                  + _joined(acceptance['physical_required'])]
    targeted = result.get('targeted_commands') or []
    if targeted:
        lines += ['', '## Targeted commands']
        for command in targeted:
            lines.append(f"- cwd `{command['cwd']}`: `{' '.join(command['argv'])}`")
            lines.append(f"  - requires: {', '.join(command['requires'])}")
    lines += ['', '## Gaps'] + [f'- {gap}' for gap in result['gaps']]
    lines += ['', '## References'] + [f'- {ref}' for ref in result['references']]
    issue = result.get('issue_context')
    if issue:
        lines += ['', '## Supplemental issue text', f"- SHA-256: {issue['sha256']}"]
        lines += [f'> {line}' for line in issue['text'].splitlines()]
    return '\n'.join(lines)


def render_context(root, registry_path, args, parser):
    try:
        result = build_cli_context(root, registry_path, args)
        if args.issue_file is not None:
            result['issue_context'] = read_issue_brief(args.issue_file)
    except (ValueError, SourceStateUnstable) as error:
        parser.error(str(error))
    except (CalledProcessError, OSError):
        parser.error('Unable to read the requested Git source state')
    if args.format == 'json':
        print(json.dumps(result, ensure_ascii=True, indent=2, sort_keys=True))
    else:
        print(_markdown(result))
