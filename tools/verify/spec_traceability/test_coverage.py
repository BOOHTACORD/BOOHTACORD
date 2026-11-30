import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from ._fixtures import packet, write
from .verify import verify


class CoverageTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.manifest = packet(self.root)

    def test_missing_backlog_req_is_reported_by_id(self):
        path = self.root / 'backlog/tasks.yaml'
        path.write_text(path.read_text().replace('REQ-TEST-39', ''), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'backlog.*REQ-TEST-39'):
            verify(self.root)

    def test_missing_requirement_text_fails_after_hash_refresh(self):
        path = self.root / self.manifest['baseline']
        path.write_text(path.read_text().replace('### REQ-TEST-39. Policy', '### Lost section'), encoding='utf-8')
        index_path = self.root / 'backlog/approved-requirements.json'
        index = json.loads(index_path.read_text())
        index['source_sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
        index_path.write_text(json.dumps(index), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'normative.*REQ-TEST-39'):
            verify(self.root)

    def test_an_id_heading_without_normative_text_is_not_sufficient(self):
        path = self.root / self.manifest['baseline']
        path.write_text(path.read_text().replace('Required behaviour.', ''), encoding='utf-8')
        index_path = self.root / 'backlog/approved-requirements.json'
        index = json.loads(index_path.read_text())
        index['source_sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
        index_path.write_text(json.dumps(index), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'normative text'):
            verify(self.root)

    def test_duplicate_legacy_id_fails(self):
        path = self.root / 'backlog/approved-requirements.json'
        index = json.loads(path.read_text())
        index['requirement_ids'][-1] = index['requirement_ids'][0]
        path.write_text(json.dumps(index), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, '39 unique'):
            verify(self.root)

    def test_missing_stable_capability_fails(self):
        write(self.root, 'SPEC.md', '\n'.join(f'- id: CAP-{i}' for i in range(1, 10)))
        with self.assertRaisesRegex(ValueError, 'CAP-10'):
            verify(self.root)
