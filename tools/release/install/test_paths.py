import tempfile
import unittest
from pathlib import Path
from .paths import compose_arguments, rollout_script


class RetainedPathTests(unittest.TestCase):
    def test_legacy_signed_runtime_and_canonical_layout_use_their_own_environment(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            self.assertEqual(compose_arguments(root), ['--project-directory', str(root), '--env-file', str(root / '.env'), '-f', str(root / 'compose.yaml')])
            self.assertEqual(rollout_script(root), root / 'scripts/deploy-images.sh')
            (root / 'deploy').mkdir()
            (root / 'deploy/compose.yaml').touch()
            self.assertEqual(compose_arguments(root), ['--project-directory', str(root / 'deploy'), '--env-file', str(root / '.env'), '-f', str(root / 'deploy/compose.yaml')])

    def test_manifest_controls_initial_install_upgrade_and_rollback(self):
        import json
        import os
        from unittest.mock import patch
        from .docker import deploy
        from .runtime import prepare_environment

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'deploy/join-sounds').mkdir(parents=True)
            overlay = root / 'deploy/join-sounds/compose.yaml'
            overlay.touch()
            (root / 'deploy/compose.yaml').touch()
            host = root / 'host'
            for existing in (False, True):
                host.write_text('JOIN_SOUND_PROCESSOR_IMAGE=old' if existing else 'PUBLIC_HOST=localhost')
                for worker in (True, False):
                    with self.subTest(existing=existing, worker=worker):
                        prepare_environment(root, host)
                        names = ['api', 'web'] + (['join-sound-processor'] if worker else [])
                        digest = 'sha256:' + 'b'*64
                        components = {name: {'index_digest': digest} for name in names}
                        services = {name: {'image': f'voice-platform-{name}@{digest}'} for name in names}
                        config = json.dumps({'services': services})
                        responses = [config, 'one'] + ([] if worker else ['', ''])
                        with patch.dict(os.environ, JOIN_SOUND_PROCESSOR_IMAGE='stale'), \
                             patch('tools.release.install.docker.docker', side_effect=responses) as docker, \
                             patch('tools.release.install.docker.subprocess.run') as rollout:
                            deploy(root, {'components': components})
                        self.assertEqual(worker, str(overlay) in docker.call_args_list[0].args)
                        env = rollout.call_args.kwargs['env']
                        self.assertEqual(worker, 'JOIN_SOUND_PROCESSOR_IMAGE' in env)
                        for name in names:
                            key = name.upper().replace('-', '_') + '_IMAGE'
                            self.assertEqual(services[name]['image'], env[key])

    def test_missing_or_different_image_aborts_before_rollout(self):
        import json
        from unittest.mock import patch
        from .docker import deploy
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest = {'components': {name: {'index_digest': 'sha256:' + 'a'*64} for name in ('api','web')}}
            for services in ({'api': {}}, {'api': {'image': 'wrong'}, 'web': {'image': 'wrong'}}):
                with patch('tools.release.install.docker.docker',
                           side_effect=[json.dumps({'services': services}), 'one']), \
                     patch('tools.release.install.docker.subprocess.run') as rollout:
                    with self.assertRaisesRegex(ValueError, 'image'):
                        deploy(root, manifest)
                    rollout.assert_not_called()
