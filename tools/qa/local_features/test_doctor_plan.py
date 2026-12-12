import io
import json
import subprocess
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

from . import doctor, doctor_plan

def plan_for(platform, present, runtime='28.1.0', found=None, buildx='pin', buildkit='1'):
    pinned = doctor_plan.toolchains()['buildx'] if buildx == 'pin' else buildx
    def probe_call(command):
        if command == ['docker', 'info', '--format', '{{.ServerVersion}}']:
            return runtime
        if command == ['docker', 'buildx', 'version']:
            return None if pinned is None else 'github.com/docker/buildx v' + pinned + ' 9e6dc59'
        return {'node': 'v24.18.0', 'flutter': 'Flutter 3.47.7', 'dart': 'Dart 3.13.5'}.get(command[0]) if command[0] in present else None
    with (
        patch.object(doctor_plan.shutil, 'which', side_effect=lambda name: '/bin/' + name if name in present else None),
        patch.object(doctor_plan, 'probe', side_effect=probe_call),
        patch.object(doctor_plan, 'devices', return_value=found or {}),
        patch.object(doctor_plan, 'os', environ={'DOCKER_BUILDKIT': buildkit}),
    ):
        return doctor_plan.build_plan(platform)

class BackwardCompatibility(unittest.TestCase):
    def test_no_argument_mode_keeps_inventory_json_and_exit_semantics(self):
        for which, expected in [(lambda name: '/bin/x', 0), (lambda name: None if name == 'flutter' else '/bin/x', 1)]:
            with patch.object(doctor.shutil, 'which', side_effect=which), patch.object(doctor, 'probe', return_value='28.1.0'), patch.object(doctor, 'devices', return_value={'android': 'emulator-5554'}):
                with redirect_stdout(io.StringIO()) as out:
                    self.assertEqual(doctor.main([]), expected)
        report = json.loads(out.getvalue())
        self.assertEqual(set(report['tools']), {'node', 'npm', 'flutter', 'docker', 'adb', 'xcrun', 'docker_runtime'})
        self.assertFalse(report['tools']['flutter'])
        self.assertEqual(report['qa_devices'], {'android': 'emulator-5554'})

    def test_probe_keeps_bounded_read_only_semantics(self):
        done = subprocess.CompletedProcess(['x'], 0, stdout='1.2.3\n', stderr='')
        with patch.object(doctor.subprocess, 'run', return_value=done):
            self.assertEqual(doctor.probe(['x']), '1.2.3')
        for failure in [OSError, subprocess.TimeoutExpired('x', 30)]:
            with patch.object(doctor.subprocess, 'run', side_effect=failure):
                self.assertIsNone(doctor.probe(['x']))

    def test_devices_discover_only_owned_native_targets(self):
        def fake(command):
            if command[:2] == ['xcrun', 'simctl']:
                return json.dumps({'devices': {'iOS': [{'isAvailable': True, 'name': 'BOOHTACORD QA iPhone', 'udid': 'IOS-UDID'}]}})
            if command == ['adb', 'devices']:
                return 'List of devices attached\nemulator-5554\tdevice\n'
            return 'BOOHTACORD_QA_API35'
        with patch.object(doctor, 'probe', side_effect=fake):
            self.assertEqual(doctor.devices(), {'ios': 'IOS-UDID', 'android': 'emulator-5554'})

    def test_plan_flag_delegates_and_plain_mode_never_calls_plan(self):
        with patch.object(doctor_plan, 'main', return_value=0) as plan, patch.object(doctor.shutil, 'which', return_value='/bin/x'), patch.object(doctor, 'probe', return_value='28'), patch.object(doctor, 'devices', return_value={}):
            with redirect_stdout(io.StringIO()):
                self.assertEqual(doctor.main(['--plan', 'web']), 0)
                doctor.main([])
        plan.assert_called_once_with(['web'])

class WebReadiness(unittest.TestCase):
    def test_web_is_ready_without_mobile_tools(self):
        report = plan_for('web', present=('node', 'npm', 'docker'))
        self.assertEqual(report['status'], 'READY')
        self.assertNotIn('missing', report)
        self.assertEqual(sorted(report['tools']), ['node', 'npm'])
        self.assertEqual(report['docker_runtime'], '28.1.0')
        self.assertEqual(report['pins']['declared']['node'], doctor_plan.toolchains()['node'])
        self.assertEqual(report['pins']['observed']['node'], 'v24.18.0')
        with patch.object(doctor_plan, 'build_plan', return_value=report), redirect_stdout(io.StringIO()):
            self.assertEqual(doctor_plan.main(['web']), 0)

    def test_missing_docker_runtime_blocks_web_with_named_reason(self):
        report = plan_for('web', present=('node', 'npm', 'docker'), runtime=None)
        self.assertEqual(report['status'], 'BLOCKED')
        self.assertEqual(report['missing'], {'runtime': ['docker-runtime']})
        self.assertIsNone(report['docker_runtime'])
        self.assertEqual(report['next_command'], 'python -m tools.qa.local_features.run --platform web')
        with patch.object(doctor_plan, 'build_plan', return_value=report), redirect_stdout(io.StringIO()):
            self.assertEqual(doctor_plan.main(['web']), 1)

    def test_missing_plugin_wrong_version_and_pinned_buildx(self):
        missing = plan_for('web', present=('node', 'npm', 'docker'), buildx=None)
        self.assertEqual(missing['status'], 'BLOCKED')
        self.assertEqual(missing['missing']['buildx'], ['buildx-missing'])
        self.assertEqual(missing['buildx']['declared'], doctor_plan.toolchains()['buildx'])
        wrong = plan_for('web', present=('node', 'npm', 'docker'), buildx='0.30.0')
        self.assertEqual(wrong['missing']['buildx'], ['buildx-version-mismatch'])
        self.assertEqual(wrong['buildx']['observed'], '0.30.0')
        disabled = plan_for('web', present=('node', 'npm', 'docker'), buildkit='0')
        self.assertEqual(disabled['missing']['buildx'], ['buildkit-disabled'])
        pinned = plan_for('web', present=('node', 'npm', 'docker'))
        self.assertEqual(pinned['status'], 'READY')
        self.assertEqual(pinned['buildx']['observed'], doctor_plan.toolchains()['buildx'])
        self.assertIsNone(pinned['buildx']['problem'])

    def test_ready_plan_reports_command_owner_cleanup_and_limits(self):
        report = plan_for('web', present=('node', 'npm', 'docker'))
        self.assertEqual(report['mode'], 'environment-plan')
        self.assertTrue(report['read_only'])
        self.assertEqual(report['status'], 'READY')
        self.assertEqual(report['next_command'], 'python -m tools.qa.local_features.run --platform web')
        self.assertIn('qa_member', report['fixture_accounts']['owner'])
        self.assertIn('Stack.close', report['fixture_accounts']['cleanup'])
        self.assertIn('not completed QA', report['limits'])

class MissingDevices(unittest.TestCase):
    def test_android_missing_prerequisites_are_named(self):
        report = plan_for('android', present=('flutter', 'docker', 'adb'), found={})
        self.assertEqual(report['missing']['qa_devices'], ['android'])
        report = plan_for('android', present=('flutter', 'docker'), found={'android': 'e'})
        self.assertEqual(report['missing']['tools'], ['adb'])

    def test_android_with_owned_device_is_ready(self):
        report = plan_for('android', present=('flutter', 'docker', 'adb'), found={'android': 'emulator-5554'})
        self.assertEqual(report['status'], 'READY')
        self.assertEqual(report['qa_devices'], {'android': 'emulator-5554'})
        for pin in ['flutter', 'dart', 'go', 'postgres']:
            self.assertEqual(report['pins']['declared'][pin], doctor_plan.toolchains()[pin])
