"""Exercise the signed installer dispatch, including fail-closed paths."""
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import Mock, patch

from tools.release.bundle.files import sha256
from ..docker import deploy
from . import plan, switch


def release():
    return {'compatibility': {'migrations': {'001.sql': 'a' * 64}, 'topology_sha256': 'x' * 64},
            'components': {name: {'index_digest': 'sha256:' + 'b' * 64} for name in ('api', 'web')}}


class SwitchTests(unittest.TestCase):
    def invoke(self, current):
        config = json.dumps({'services': {
            name: {'image': 'voice-platform-' + name + '@' + item['index_digest']}
            for name, item in release()['components'].items()}})
        with patch('tools.release.install.docker.docker', side_effect=[config, 'one', '']), \
                patch('tools.release.install.docker.prepare_rollout') as cold:
            try:
                return deploy(Path('/retained'), release(), current)
            finally:
                cold.assert_not_called()

    def test_equal_signed_inventories_never_fall_back_on_failed_probe(self):
        with patch.object(switch, 'apply', side_effect=ValueError('unavailable')) as apply:
            with self.assertRaisesRegex(ValueError, 'unavailable'):
                self.invoke(release())
            apply.assert_called_once()

    def test_incompatible_switch_blocks_before_modifying_services(self):
        current = release()
        current['compatibility']['migrations']['002.sql'] = 'another'
        with patch.object(plan, 'endpoint') as endpoint:
            endpoint.return_value.rooms.return_value = [{'name': 'voice:test', 'num_participants': 1}]
            with self.assertRaisesRegex(ValueError, 'Active voice'):
                self.invoke(current)

    def test_catalog_only_change_requires_matching_authenticated_infrastructure(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp) / 'new'
            catalog = directory / 'deploy/client-updates/catalog.json'
            catalog.parent.mkdir(parents=True)
            catalog.write_text('old')
            config = directory / 'deploy/compose.yaml'
            config.write_text('before')
            archive = Path(tmp) / 'old/runtime.tar.gz'
            archive.parent.mkdir()
            with tarfile.open(archive, 'w:gz') as stream:
                stream.add(directory / 'deploy', 'deploy')
            current = release()
            current.update(source_revision='old', files={'runtime.tar.gz': {'sha256': sha256(archive)}})
            current['compatibility']['topology_sha256'] = 'old'
            catalog.write_text('new')
            self.assertTrue(plan.compatible(current, release(), directory))
            config.write_text('changed')
            self.assertFalse(plan.compatible(current, release(), directory))
            archive.write_text('tampered')
            with self.assertRaisesRegex(ValueError, 'checksum'):
                plan.compatible(current, release(), directory)

    def test_healthy_api_cannot_hide_replaced_sfu_or_proxy(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(switch, 'endpoint') as endpoint, \
                patch.object(switch, 'preserved', side_effect=[{'proxy': 1}, {'proxy': 2}]), \
                patch.object(switch.proxy, 'ensure'), patch.object(switch.proxy, 'barrier'), \
                patch('tools.release.install.observation.http_probe', return_value=True), \
                patch.object(switch, 'healthy'), patch.object(switch.subprocess, 'run'):
            endpoint.return_value.rooms.return_value = []
            directory = Path(tmp)
            (directory / '.env').write_text('API_IMAGE=previous\nPUBLIC_HOST=localhost\n')
            with self.assertRaisesRegex(ValueError, 'restarted'):
                switch.apply(directory, release(), {}, Mock(), Mock())
            content = (directory / '.env').read_text()
            self.assertNotIn('previous', content)
            self.assertIn('PUBLIC_HOST=localhost', content)
            self.assertIn('API_IMAGE=voice-platform-api@sha256:', content)

    def test_first_up_uses_target_overlay_despite_previous_environment(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(switch, 'endpoint') as endpoint, \
                patch.object(switch, 'preserved', return_value={}), \
                patch.object(switch.proxy, 'ensure'), patch.object(switch.proxy, 'barrier'), \
                patch('tools.release.install.observation.http_probe', return_value=True), \
                patch.object(switch, 'healthy'), patch.object(switch.subprocess, 'run') as run, \
                patch.object(switch.timings, 'continuous'):
            endpoint.return_value.rooms.return_value = []
            directory = Path(tmp)
            overlay = directory / 'deploy/join-sounds/compose.yaml'
            overlay.parent.mkdir(parents=True)
            overlay.touch()
            (directory / 'deploy/compose.yaml').touch()
            (directory / '.env').write_text('API_IMAGE=previous\nPUBLIC_HOST=localhost\n')
            target = release()
            target['components']['join-sound-processor'] = {'index_digest': 'sha256:'+'c'*64}
            switch.apply(directory, target, {}, Mock(), Mock())
            up, = [call.args[0] for call in run.call_args_list if 'up' in call.args[0]]
            self.assertIn(str(overlay), up)
            self.assertIn('join-sound-processor', up)

    def test_voice_read_failure_prevents_rollout_before_switch(self):
        with patch.object(switch, 'preserved', return_value={}), patch.object(switch, 'endpoint') as endpoint, \
                patch.object(switch, 'switch') as apply:
            for probe in (endpoint.return_value.rooms, endpoint):
                probe.side_effect = TimeoutError()
                with self.assertRaisesRegex(ValueError, 'voice_before_switch_unavailable'):
                    switch.apply(Path('/fixture'), release(), {}, Mock(), Mock())
                apply.assert_not_called()
