from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from .native_source import native_alignment


class NativeSourceTest(TestCase):
    def test_requires_matching_native_inputs_and_accepts_only_text_newline_difference(self):
        with TemporaryDirectory() as a, TemporaryDirectory() as b:
            root, native = Path(a), Path(b)
            for p in (root, native): (p/'clients/flutter').mkdir(parents=True)
            path = 'clients/flutter/source.dart'
            (root/path).write_bytes(b'voice\n')
            (native/path).write_bytes(b'voice\r\n')
            with patch('tools.qa.voice_recovery.native_source.subprocess.check_output', return_value=(path+'\0').encode()):
                self.assertEqual(native_alignment(root, native)['files'], 1)
                (native/path).write_bytes(b'other\n')
                with self.assertRaisesRegex(ValueError, 'source differs'): native_alignment(root, native)
                (native/path).unlink()
                with self.assertRaisesRegex(ValueError, 'source differs'): native_alignment(root, native)

    def test_binary_content_is_not_normalized(self):
        with TemporaryDirectory() as a, TemporaryDirectory() as b:
            root, native = Path(a), Path(b)
            for p in (root, native): (p/'clients/flutter').mkdir(parents=True)
            path = 'clients/flutter/asset.bin'
            (root/path).write_bytes(b'\0\n')
            (native/path).write_bytes(b'\0\r\n')
            with patch('tools.qa.voice_recovery.native_source.subprocess.check_output', return_value=(path+'\0').encode()):
                with self.assertRaisesRegex(ValueError, 'source differs'): native_alignment(root, native)
