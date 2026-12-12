"""Native listener recovery against an owned API/SFU, without user settings."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import socket
import ssl
import subprocess
import tempfile
import time
from tools.qa.local_features.source_identity import source_identity, source_stability
from .stack import Stack
from tools.qa.realtime_recovery.native.device import device_ports
from tools.qa.realtime_recovery.native.process import run_native
from tools.qa.realtime_recovery.native.prepare import remove_generated
from .control import outage_control
from .native_plan import outage_roles, validate_scenario
from .native_source import native_alignment, remove_bridge_generated


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--platform', required=True, choices=('windows', 'android'))
    parser.add_argument('--device', required=True)
    parser.add_argument('--flutter', default='flutter')
    parser.add_argument('--adb', default='adb')
    parser.add_argument('--native-source-root', help='Actual checkout used by a local Flutter bridge')
    parser.add_argument('--ice-address', default='127.0.0.1', help='Local private interface for native ICE across WSL')
    parser.add_argument('--output', default='.out/recovery-native-'+time.strftime('%Y%m%d-%H%M%S'))
    parser.add_argument('--outage', choices=('api', 'sfu', 'both'), default='both',
                        help='Owned service fault; each case lasts 120 real seconds')
    args = parser.parse_args()
    roles = outage_roles(args.outage)
    root = Path(__file__).resolve().parents[3]
    destination = (root/args.output).resolve()
    if not destination.is_relative_to(root/'.out'): raise ValueError('Owned output required')
    destination.mkdir(parents=True, exist_ok=False)
    remove_generated(root)
    native_root = Path(args.native_source_root).resolve() if args.native_source_root else root
    remove_bridge_generated(native_root)
    alignment = native_alignment(root, native_root)
    source = source_identity(root)
    result = dict(status='FAIL', platform=args.platform, source_before=source,
                  native_sources_before=alignment,
                  storage_adapters='test-only memory preferences/cookies', physical_audio='NOT_RUN',
                  outage_roles=list(roles))
    with tempfile.TemporaryDirectory(prefix='recovery-native-', dir=root/'.out') as directory:
        work = Path(directory); stack = Stack(root, work, ice_address=args.ice_address)
        try:
            stack.start()
            with socket.create_connection(('127.0.0.1', 4910), timeout=5) as plain:
                with ssl._create_unverified_context().wrap_socket(plain, server_hostname='localhost') as secure:
                    pin = hashlib.sha256(secure.getpeercert(binary_form=True)).hexdigest()
            with outage_control(stack) as control, device_ports(args.platform, args.device, args.adb,
                    [4910, 4981, int(control['base'].rsplit(':', 1)[1])]):
                defines = work/'defines.json'
                defines.write_text(json.dumps(dict(QA_API_BASE='https://localhost:4910/api/v1',
                    QA_CERT_SHA256=pin, QA_PASSWORD=stack.password,
                    QA_CONTROL_URL=control['base'], QA_CONTROL_TOKEN=control['token'],
                    QA_OUTAGE_ROLES=','.join(roles))), encoding='utf-8')
                defines.chmod(0o600)
                with (destination/'private-run.log').open('w', encoding='utf-8') as log:
                    run_native([args.flutter, 'drive', '--driver', 'test_driver/issue648_recovery.dart',
                        '--target', 'integration_test/issue648_recovery_test.dart', '-d', args.device,
                        '--dart-define-from-file', str(defines)], cwd=root/'clients/flutter',
                        env=dict(os.environ, BOOHTACORD_NATIVE_CAPTURE_DIR=str(destination)),
                        stdout=log, stderr=subprocess.STDOUT)
            result['scenario'] = json.loads((destination/'scenario.json').read_text())
            validate_scenario(result['scenario'], roles)
            result['status'] = 'PASS'
        finally:
            stack.close(); result['owned_resources_removed'] = True
            remove_generated(root)
            remove_bridge_generated(native_root)
            result['native_sources_after'] = native_alignment(root, native_root)
            if result['native_sources_after'] != alignment: result['status'] = 'BLOCKED'
            result['source_after'] = source_identity(root)
            result['source_stability'] = source_stability(source, result['source_after'])
            if result['source_stability']['status'] != 'PASS': result['status'] = 'BLOCKED'
            (destination/'runtime.json').write_text(json.dumps(result, indent=2)+'\n', encoding='utf-8')
    if result['status'] != 'PASS': raise SystemExit('Native source stability failed')
    print('VOICE_RECOVERY_NATIVE_PASS '+args.platform)


if __name__ == '__main__': main()
