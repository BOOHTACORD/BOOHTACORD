"""Exercise the authenticated three-to-two change without a Docker daemon."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools.release.bundle.manifest import WORKER
from ..docker import deploy
from ..paths import image_pins

CID = 'c' * 64
DIGEST = 'sha256:' + 'a' * 64
IMAGE_ID = 'sha256:' + 'e' * 64
PIN = f'voice-platform-{WORKER}@{DIGEST}'


def release(worker):
    names = ['api', 'web'] + ([WORKER] if worker else [])
    return {'components': {name: {'index_digest': DIGEST} for name in names}}


class Fixture:
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        overlay = self.root / 'deploy/join-sounds/compose.yaml'
        overlay.parent.mkdir(parents=True)
        overlay.touch()
        (self.root / 'deploy/compose.yaml').touch()
        self.cid, self.project = CID, 'voice-platform'
        self.labels = {'com.docker.compose.'+key: value for key, value in
                       [('project', self.project), ('service', WORKER), ('oneoff', 'False')]}
        self.digest, self.pin = IMAGE_ID, PIN
        self.events = []
        self.stuck = False
        for key, effect in [('docker', self.docker), ('plan.endpoint', None), ('watch.require_idle', None),
                            ('plan.compatible', lambda *_: True), ('switch.apply', self.switched)]:
            manager = patch('tools.release.install.docker.' + key, side_effect=effect)
            self.addCleanup(manager.stop)
            manager.start()

    def switched(self, *_):
        self.events.append('switch')

    def docker(self, *args, **kwargs):
        if args[0] == 'compose':
            if 'ps' in args:
                return 'api'
            services = {key: {'image': value} for key, value in zip(['api','web',WORKER],
                        image_pins(release(True)).values()) if value in kwargs['env'].values()}
            return json.dumps({'name': self.project, 'services': services})
        self.events.append(args[0])
        if args[0] == 'ps':
            self.assertIn('--no-trunc', args)
            self.assertIn('label=com.docker.compose.project=voice-platform', args)
            self.assertIn('label=com.docker.compose.service=' + WORKER, args)
            return self.cid
        if args == ('image', 'inspect', '--format', '{{.Id}}', PIN):
            return IMAGE_ID
        if args == ('container', 'inspect', CID):
            return json.dumps([{'Id': CID, 'Image': self.digest, 'Config': {
                'Labels': self.labels, 'Image': self.pin}}])
        self.assertEqual(args, ('container', 'stop', '--time', '10', CID))
        if not self.stuck:
            self.cid = ''


class TransitionTests(Fixture, unittest.TestCase):
    def test_only_three_to_two_stops_after_success(self):
        for old, new in [(False, False), (False, True), (True, True), (True, False)]:
            self.events.clear()
            self.cid = CID if old else ''
            deploy(self.root, release(new), release(old))
            if old and not new:
                self.assertEqual(self.events, ['ps','container','image','switch','ps','container','ps'])
                self.assertEqual(self.cid, '')
            elif new:
                self.assertEqual(self.events, ['switch'])
            else:
                self.assertEqual(self.events, ['ps', 'switch', 'ps'])

    def test_ownership_or_digest_mismatch_blocks_before_switch(self):
        for field in ('project','service','oneoff'):
            with self.subTest(field=field), patch.dict(self.labels, {'com.docker.compose.'+field: 'wrong'}):
                with self.assertRaises(ValueError):
                    deploy(self.root, release(False), release(True))
        for key, value in [('project','other'), ('pin', 'wrong'), ('digest', DIGEST), ('cid', CID+'\n'+CID)]:
            with patch.object(self, key, value), self.assertRaises(ValueError):
                deploy(self.root, release(False), release(True))
        self.assertNotIn('switch', self.events)
        self.assertEqual(self.cid, CID)

    def test_failed_switch_replacement_and_failed_stop(self):
        for effect in (RuntimeError('failed'), lambda *_: setattr(self, 'cid', 'd'*64)):
            self.cid = CID
            with patch('tools.release.install.docker.switch.apply', side_effect=effect), \
                    self.assertRaises((ValueError, RuntimeError)):
                deploy(self.root, release(False), release(True))
            self.assertNotEqual('', self.cid)
        self.cid, self.stuck = CID, True
        phases = []
        with self.assertRaises(ValueError):
            deploy(self.root, release(False), release(True), mark=phases.append)
        self.assertEqual('runtime_verification', phases[-1])

    def test_absent_worker_is_not_an_authority_to_stop_a_new_container(self):
        self.cid = ''
        deploy(self.root, release(False), release(True))
        self.assertEqual(self.events, ['ps', 'switch', 'ps'])
        with patch('tools.release.install.docker.switch.apply', side_effect=lambda *_: setattr(self, 'cid', CID)):
            with self.assertRaisesRegex(ValueError, 'changed during rollout'):
                deploy(self.root, release(False), release(True))
        self.assertEqual(self.cid, CID)
