"""Host-specific invocation for the paired Android/Web checks."""
import os
import subprocess
import sys

from tools.qa.critical_client_acceptance.stack import Stack as CriticalStack
from tools.qa.local_features.stack import Stack as PortableStack
from tools.qa.local_features.selection import host_command


def pair_stack(root, work, platform=sys.platform):
    # Both stack types enforce local_docker() before starting any services.
    cls = PortableStack if platform == 'win32' else CriticalStack
    return cls(root, work)


def docker_context(platform=sys.platform, environment=os.environ):
    if platform == 'win32':
        return environment.get('DOCKER_CONTEXT') or 'desktop-linux'
    return 'colima-boohtacord-qa'


def start_flutter_drive(root, args, environment, output):
    return subprocess.Popen(
        host_command(args), cwd=root / 'clients/flutter', env=environment,
        stdout=output, stderr=subprocess.STDOUT, text=True,
    )


def device_environment(adb, device):
    def property_value(key):
        value = adb(device, 'shell', 'getprop', key).stdout.strip()
        if not value:
            raise ValueError(f'Android QA device is missing {key}')
        return value

    name = adb(device, 'emu', 'avd', 'name').stdout.strip().splitlines()
    if not name or not name[0].startswith('BOOHTACORD_QA'):
        raise ValueError('Expected the dedicated Android QA emulator')
    release = property_value('ro.build.version.release')
    sdk = property_value('ro.build.version.sdk')
    abi = property_value('ro.product.cpu.abi')
    return {
        'runtime': f'Android {release} / API {sdk} {abi} emulator',
        'model': property_value('ro.product.model'),
        'avd': name[0],
        'device': device,
        'physical_device': False,
    }


def product_source(root):
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    changes = subprocess.check_output([
        'git', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--',
        'clients', 'backend', 'contracts',
    ], cwd=root)
    return {
        'working_tree_head': head,
        'working_tree_clean_product_source': not changes,
    }
