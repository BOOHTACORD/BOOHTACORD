"""Read-only environment plan for one QA platform; never a QA result."""
import argparse
import json
import os
import re
import shutil
from pathlib import Path

from .doctor import devices, probe

PLATFORM_TOOLS = {'web': ['node', 'npm'],
                  'android': ['flutter', 'docker', 'adb'],
                  'ios': ['flutter', 'docker', 'xcrun']}
PLATFORM_PINS = {'web': ['node'], 'android': ['flutter', 'dart'], 'ios': ['flutter', 'dart']}
STACK_PINS = ['go', 'postgres']
VERSION_COMMANDS = {'node': ['node', '--version'],
                    'flutter': ['flutter', '--version'],
                    'dart': ['dart', '--version']}
NEXT_COMMAND = 'python -m tools.qa.local_features.run --platform {}'
FIXTURE_ACCOUNTS = {
    'owner': ('the QA run owns the disposable fixture accounts: tools.qa.local_features.run '
              'starts the isolated qa-client-* stack (tools/qa/client_lifecycle/stack.py) with an '
              'ephemeral admin password and seeded qa_member_* members; no production account is used'),
    'cleanup': ('the QA runner owns teardown: Stack.close() removes owned containers, networks and '
                'images, the temporary work directory is discarded, the tmpfs database dies with its '
                'container and loopback reverses are removed after the run; this plan adds no start '
                'or cleanup paths'),
}


def toolchains():
    return json.loads((Path(__file__).resolve().parents[3] / 'tools' / 'toolchains.json').read_text())


def observed_version(name):
    if not shutil.which(name):
        return None
    output = probe(VERSION_COMMANDS[name])
    return output.splitlines()[0].strip() if output else None


def buildx_state(declared):
    if os.environ.get('DOCKER_BUILDKIT') == '0':
        return {'declared': declared, 'observed': None, 'code': 'buildkit-disabled',
                'problem': 'BuildKit must stay enabled; DOCKER_BUILDKIT=0 blocks the QA stack build'}
    output = probe(['docker', 'buildx', 'version'])
    match = re.search(r'(\d+\.\d+\.\d+)', output or '')
    observed = match.group(1) if match else None
    if output is None:
        return {'declared': declared, 'observed': None, 'code': 'buildx-missing',
                'problem': 'the docker buildx plugin must answer docker buildx version'}
    if observed is None:
        return {'declared': declared, 'observed': None, 'code': 'buildx-unreadable',
                'problem': 'docker buildx version must print a readable semantic version'}
    if observed != declared:
        return {'declared': declared, 'observed': observed, 'code': 'buildx-version-mismatch',
                'problem': 'Buildx must match the declared pin ' + declared + '; observed ' + observed}
    return {'declared': declared, 'observed': observed, 'code': None, 'problem': None}


def build_plan(platform):
    pins = toolchains()
    tools = {name: shutil.which(name) is not None for name in PLATFORM_TOOLS[platform]}
    runtime = probe(['docker', 'info', '--format', '{{.ServerVersion}}'])
    found = {} if platform == 'web' else devices()
    declared = {name: pins[name] for name in PLATFORM_PINS[platform] + STACK_PINS}
    observed = {name: observed_version(name) for name in PLATFORM_PINS[platform]}
    buildx = buildx_state(pins.get('buildx'))
    missing = {'tools': [name for name, ok in tools.items() if not ok],
               'runtime': [] if runtime else ['docker-runtime'],
               'buildx': [] if buildx['code'] is None else [buildx['code']],
               'qa_devices': [] if platform == 'web' or platform in found else [platform]}
    missing = {kind: names for kind, names in missing.items() if names}
    return {'mode': 'environment-plan', 'read_only': True, 'platform': platform,
            'status': 'BLOCKED' if missing else 'READY',
            **({'missing': missing} if missing else {}),
            'tools': tools, 'docker_runtime': runtime, 'buildx': buildx, 'qa_devices': found,
            'pins': {'declared': declared, 'observed': observed,
                     'source': 'tools/toolchains.json',
                     'note': 'go and postgres are isolated-stack container pins, not host tools'},
            'next_command': NEXT_COMMAND.format(platform),
            'fixture_accounts': FIXTURE_ACCOUNTS,
            'limits': ('prerequisite availability for the checks in this plan only; not a runtime, '
                       'installed-release, physical-device or media PASS and not completed QA')}


def main(argv):
    parser = argparse.ArgumentParser(prog='python -m tools.qa.local_features.doctor --plan')
    parser.add_argument('platform', choices=['web', 'android', 'ios'])
    args = parser.parse_args(argv)
    report = build_plan(args.platform)
    print(json.dumps(report, indent=2))
    return 1 if report['status'] == 'BLOCKED' else 0