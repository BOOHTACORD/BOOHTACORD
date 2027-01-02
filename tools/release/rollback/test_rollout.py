from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch
from .rollout import transition
from .test_admission import AdmissionCases, docker_without_worker


class RollbackTransitionTests(unittest.TestCase):
    def test_interruption_restores_current_while_identity_agrees(self):
        with patch('tools.release.rollback.rollout.identities', return_value={'id': 'same'}), \
             patch('tools.release.rollback.rollout.apply', side_effect=[KeyboardInterrupt(), None]) as apply:
            with self.assertRaises(KeyboardInterrupt):
                transition('previous', {}, 'current', {}, 'host.env')
            self.assertEqual([call.args[0] for call in apply.call_args_list], ['previous', 'current'])

    def test_failed_previous_rollout_restores_current_once(self):
        with patch('tools.release.rollback.rollout.identities', return_value={'volume': 'same'}), \
             patch('tools.release.rollback.rollout.apply', side_effect=[RuntimeError('unhealthy'), None]) as apply:
            with self.assertRaisesRegex(RuntimeError, 'unhealthy'):
                transition('previous', {}, 'current', {}, 'host.env')
            self.assertEqual([call.args[0] for call in apply.call_args_list], ['previous', 'current'])

    def test_identity_drift_blocks_automatic_restore(self):
        with patch('tools.release.rollback.rollout.identities', side_effect=[{'id': 'old'}, {'id': 'changed'}]), \
             patch('tools.release.rollback.rollout.apply', side_effect=RuntimeError('unhealthy')) as apply:
            with self.assertRaisesRegex(RuntimeError, 'identity changed'):
                transition('previous', {}, 'current', {}, 'host.env')
            self.assertEqual(apply.call_count, 1)

    def test_successful_rehearsal_returns_to_current(self):
        with patch('tools.release.rollback.rollout.identities', return_value={'id': 'same'}), \
             patch('tools.release.rollback.rollout.apply') as apply, \
             patch('tools.release.rollback.rollout.time.sleep'):
            transition('previous', {}, 'current', {}, 'host.env', rehearse=True, observe=30)
            self.assertEqual([call.args[0] for call in apply.call_args_list], ['previous', 'current'])

    def test_failed_restore_is_not_retried_implicitly(self):
        with patch('tools.release.rollback.rollout.identities', return_value={'id': 'same'}), \
             patch('tools.release.rollback.rollout.apply', side_effect=[None, RuntimeError('restore failed')]) as apply, \
             patch('tools.release.rollback.rollout.time.sleep'):
            with self.assertRaisesRegex(RuntimeError, 'restore failed'):
                transition('previous', {}, 'current', {}, 'host.env', rehearse=True, observe=30)
            self.assertEqual(apply.call_count, 2)


class VoiceGuardTests(AdmissionCases, unittest.TestCase):
    def setUp(self):
        self.events = []
        self.endpoint = self.mock('tools.release.install.continuity.plan.endpoint').return_value
        self.endpoint.rooms.return_value = []
        self.mock('tools.release.rollback.rollout.identities', return_value={'id': 'same'})
        self.mock('tools.release.rollback.rollout.time.sleep')
        self.mock('tools.release.rollback.rollout.prepare_environment',
                  side_effect=lambda path, env: self.events.append(('prepare', path)))
        self.mock('tools.release.rollback.rollout.load_images')
        self.verify = self.mock('tools.release.rollback.rollout.verify_running')
        self.mock('tools.release.install.docker.docker', side_effect=docker_without_worker)
        self.run = self.mock('tools.release.install.docker.subprocess.run', side_effect=self.rollout)

    def mock(self, name, **options):
        manager = patch(name, **options)
        self.addCleanup(manager.stop)
        return manager.start()

    def rollout(self, command, *, env, check):
        self.events.append(('guarded', env.get('VOICE_PLATFORM_CHECK_IDLE')))

    def rehearse(self):
        root = Path(__file__).resolve().parents[3]
        manifest = {'components': {}}
        transition(root, manifest, root, manifest, 'host.env', rehearse=True)

    def test_busy_or_unreachable_blocks_before_any_mutation_or_restore(self):
        for result in ([{'name': 'voice:test', 'numParticipants': 2}], TimeoutError()):
            with self.subTest(result=result):
                self.endpoint.rooms.side_effect = [result]
                with self.assertRaisesRegex(RuntimeError, 'voice preflight'):
                    self.rehearse()
                self.assertEqual(self.events, [])

    def test_idle_rollback_and_return_both_preflight_and_request_second_check(self):
        self.endpoint.rooms.side_effect = lambda: self.events.append(('preflight', None)) or []
        self.rehearse()
        self.assertEqual([item[0] for item in self.events], ['preflight', 'prepare', 'guarded'] * 2)
        self.assertEqual([self.events[i][1] for i in (2, 5)], ['1', '1'])

    def test_restore_refused_during_rehearsal_and_failure_recovery(self):
        for failure in (None, RuntimeError('unhealthy')):
            with self.subTest(failure=failure):
                self.verify.side_effect = failure
                self.endpoint.rooms.side_effect = [[], TimeoutError()]
                self.events.clear()
                with self.assertRaisesRegex(RuntimeError, 'restore incomplete'):
                    self.rehearse()
                self.assertEqual([item[0] for item in self.events], ['prepare', 'guarded'])

    def test_launcher_without_second_check_is_refused(self):
        with patch('tools.release.rollback.rollout.rollout_script', return_value=Path(__file__)):
            with self.assertRaisesRegex(RuntimeError, 'unsupported'):
                self.rehearse()
        self.assertEqual(self.events, [])

    def test_late_join_blocks_without_implicit_second_switch(self):
        def refused(command, *, env, check):
            self.rollout(command, env=env, check=check)
            Path(env['VOICE_PLATFORM_DELIVERY_PHASES']).write_text(
                'rollout_started 1\nmaintenance_requested 2\nmaintenance_enabled 3\nmaintenance_disabled 4\n')
            from tools.release.install.continuity import idle
            with patch.object(idle, 'endpoint', side_effect=TimeoutError()):
                with self.assertRaises(SystemExit) as result:
                    idle.main()
            self.assertEqual(result.exception.code, 75)
            raise subprocess.CalledProcessError(result.exception.code, command)
        self.run.side_effect = refused
        with self.assertRaisesRegex(RuntimeError, 'voice check'):
            self.rehearse()
        self.assertEqual(self.run.call_count, 1)
        self.verify.assert_not_called()
