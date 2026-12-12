"""Focused tests for the optional local issue brief reader (issue #875)."""
import hashlib
import os
import tempfile
import unittest
from pathlib import Path

from tools.product_map.context.issue_brief import read_issue_brief


class ReadIssueBriefTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)

    def test_utf8_text_with_raw_byte_digest(self):
        raw = 'héllo issue\r\nsecond line\r\n'.encode('utf-8')
        target = self.root / 'brief.md'
        target.write_bytes(raw)
        result = read_issue_brief(str(target))
        self.assertEqual(set(result), {'text', 'sha256'})
        self.assertEqual(result['text'], raw.decode('utf-8'))
        self.assertEqual(result['sha256'], hashlib.sha256(raw).hexdigest())

    def test_crlf_line_endings_are_preserved(self):
        target = self.root / 'crlf.md'
        target.write_bytes(b'alpha\r\nbeta\r\n')
        self.assertEqual(read_issue_brief(target)['text'], 'alpha\r\nbeta\r\n')

    def test_invalid_utf8_is_rejected_without_leaking_contents(self):
        target = self.root / 'broken.md'
        target.write_bytes(b'SECRET-BRIEF-CONTENT\n\x80\x81')
        with self.assertRaises(ValueError) as caught:
            read_issue_brief(target)
        message = str(caught.exception)
        self.assertIn('--issue-file', message)
        self.assertNotIn('SECRET-BRIEF-CONTENT', message)

    def test_maximum_size_accepted_and_overflow_rejected(self):
        maximum = self.root / 'max.md'
        maximum.write_bytes(b'x' * 16384)
        self.assertEqual(read_issue_brief(maximum)['text'], 'x' * 16384)
        oversized = self.root / 'huge.md'
        oversized.write_bytes(b'x' * 16385)
        with self.assertRaises(ValueError) as caught:
            read_issue_brief(oversized)
        self.assertIn('--issue-file', str(caught.exception))

    def test_missing_file_and_directory_are_rejected(self):
        with self.assertRaises(ValueError) as caught:
            read_issue_brief(self.root / 'absent.md')
        self.assertIn('--issue-file', str(caught.exception))
        folder = self.root / 'folder'
        folder.mkdir()
        with self.assertRaises(ValueError) as caught:
            read_issue_brief(folder)
        self.assertIn('--issue-file', str(caught.exception))

    def test_relative_path_resolves_against_invocation_cwd(self):
        relative = self.root / 'relative.md'
        relative.write_bytes('relative brief\n'.encode('utf-8'))
        previous = os.getcwd()
        os.chdir(self.root)
        try:
            result = read_issue_brief('relative.md')
            self.assertEqual(result['text'], 'relative brief\n')
        finally:
            os.chdir(previous)


if __name__ == '__main__':
    unittest.main()
