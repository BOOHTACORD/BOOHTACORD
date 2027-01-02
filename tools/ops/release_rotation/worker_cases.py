"""Worker retention alongside two-component release history."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools.release.bundle.manifest import WORKER
from . import catalog, policy, run


class WorkerRotationTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.images = {}
        self.containers = []
        self.current, self.previous = '1' * 40, '2' * 40
        for revision, names in [(self.current, ('api', 'web', WORKER)), (self.previous, ('api', 'web'))]:
            directory = self.root / revision
            directory.mkdir()
            components, files = {}, {}
            for name in names:
                digest = f'sha256:{len(self.images):064x}'
                self.images['voice-platform-' + name + '@' + digest] = digest
                archive = name + '.oci.tar'
                components[name] = {'archive':archive, 'index_digest':digest}
                files[archive] = {'bytes':3}
                (directory / archive).write_bytes(b'oci')
                if revision == self.current:
                    self.containers.append({'project':'voice-platform', 'revision':revision, 'service':name,
                                            'status':'running', 'image':digest, 'mounts':[]})
            (directory / 'manifest.json').write_text(json.dumps({
                'source_revision':revision, 'components':components, 'files':files}))
            (directory / 'manifest.json.sig').write_text('fixture')
        self.worker = next(ref for ref in self.images if WORKER in ref)
        for obj, name, value in [(catalog, 'verify', None), (catalog, 'validate', None),
                                 (catalog, 'previous', self.previous), (run, 'containers', self.containers)]:
            manager = patch.object(obj, name, return_value=value)
            self.addCleanup(manager.stop)
            manager.start()

    def plan(self):
        listing = '\n'.join(json.dumps({'Repository':ref.split('@')[0], 'ID':image,
                                       'Digest':ref.split('@')[1]}) for ref, image in self.images.items())
        with patch.object(run, 'RELEASE_ROOT', self.root), \
                patch.object(run, 'docker', side_effect=[str(self.root),str(self.root),listing]):
            return run.locked_plan()

    def test_pair_and_triple_must_retain_all_images_and_archives(self):
        receipt, obsolete, candidates, state = self.plan()
        self.assertEqual(receipt['retained_revisions'], [self.current,self.previous])
        self.assertEqual((obsolete,candidates), ([],[]))
        self.assertEqual(self.images, state[2])
        image = self.images.pop(self.worker)
        with self.assertRaisesRegex(ValueError, 'image'):
            self.plan()
        self.images[self.worker] = image
        (self.root / self.current / (WORKER + '.oci.tar')).unlink()
        with self.assertRaisesRegex(ValueError, 'archive'):
            self.plan()

    def test_missing_running_worker_blocks_plan(self):
        self.containers.pop()
        with self.assertRaises(ValueError):
            self.plan()

    def test_obsolete_worker_with_shared_or_in_use_id_is_protected(self):
        rows = catalog.inventory(self.root, self.root / 'key')
        self.assertEqual(5, sum(len(row['archives']) for row in rows))
        def candidates(in_use):
            return policy.image_candidates(rows,{self.previous},self.images,in_use)
        self.assertEqual(3,len(candidates(set())))
        self.assertIn(self.worker,candidates(set()))
        self.assertNotIn(self.worker,candidates({self.images[self.worker]}))
        self.images[self.worker] = list(self.images.values())[-1]
        self.assertNotIn(self.worker,candidates(set()))
