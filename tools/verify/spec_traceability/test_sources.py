import tempfile
import unittest
from pathlib import Path

from ._fixtures import packet, save, write
from .verify import verify


class SourcesTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.manifest = packet(self.root)

    def test_repo_only_packet_reports_distinct_checks_not_semantic_approval(self):
        result = verify(self.root)
        self.assertEqual(result['requirement_count'], 39)
        self.assertEqual(result['capability_count'], 10)
        self.assertEqual(result['revision'], '2026-11-30.1')
        self.assertEqual(result['legacy_provenance'], 'not requested')
        self.assertEqual(result['semantic_approval'], 'not attested by this check')

    def test_missing_mandatory_text_fails_even_with_intact_index(self):
        (self.root / self.manifest['baseline']).unlink()
        with self.assertRaisesRegex(ValueError, 'mandatory source'):
            verify(self.root)

    def test_current_source_is_mandatory_and_registered(self):
        self.manifest['documents'] = []
        save(self.root, self.manifest)
        with self.assertRaisesRegex(ValueError, 'current.*documents'):
            verify(self.root)

    def test_changed_original_bytes_reject_provenance(self):
        with (self.root / self.manifest['baseline']).open('ab') as stream:
            stream.write(b'changed')
        with self.assertRaisesRegex(ValueError, 'SHA-256'):
            verify(self.root)

    def test_unresolved_local_normative_reference_fails(self):
        write(self.root, self.manifest['current'],
              '# Current\nRequirements-Revision: 2026-11-30.1\n[Missing](missing.md)\n')
        with self.assertRaisesRegex(ValueError, 'reference'):
            verify(self.root)

    def test_unresolved_normative_fragment_fails(self):
        path = self.root / self.manifest['current']
        path.write_text(path.read_text(encoding='utf-8').replace('#decision', '#absent'), encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'fragment'):
            verify(self.root)

    def test_personal_or_escaping_mandatory_path_is_rejected(self):
        for path in ('C:/Users/owner/brief.md', '../brief.md', '/tmp/brief.md'):
            with self.subTest(path=path):
                self.manifest['baseline'] = path
                save(self.root, self.manifest)
                with self.assertRaisesRegex(ValueError, 'repository-relative'):
                    verify(self.root)

    def test_revision_mismatch_fails(self):
        self.manifest['revision'] = '2026-12-01.1'
        save(self.root, self.manifest)
        with self.assertRaisesRegex(ValueError, 'revision'):
            verify(self.root)

    def test_explicit_optional_original_must_exist_and_match(self):
        with self.assertRaisesRegex(ValueError, 'Explicit legacy'):
            verify(self.root, self.root / 'unavailable.md')
        path = self.root / 'outside-original.md'
        path.write_bytes((self.root / self.manifest['baseline']).read_bytes())
        self.assertEqual(verify(self.root, path)['legacy_provenance'], 'SHA-256 matched')
        path.write_bytes(b'unrelated')
        with self.assertRaisesRegex(ValueError, 'Explicit legacy.*SHA-256'):
            verify(self.root, path)
