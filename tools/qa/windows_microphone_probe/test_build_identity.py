import hashlib
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from .build_identity import capture_identity, expected_sdk


class WindowsBuild(unittest.TestCase):
    def test_require_the_pinned_sdk_and_the_same_debug_build(self):
        with tempfile.TemporaryDirectory() as work:
            app = Path(work)
            vendor = app / 'packages/flutter_webrtc/third_party'
            archive = vendor / 'downloads/r2/libwebrtc-win-x64-release.zip'
            archive.parent.mkdir(parents=True)
            with ZipFile(archive, 'w') as stream:
                stream.writestr('libwebrtc-x64-release/lib/libwebrtc.dll', b'sdk')
            digest = hashlib.sha256(archive.read_bytes()).hexdigest()
            (vendor / 'libwebrtc_version.ini').write_text(
                f'[libwebrtc]\nwindows_sha256 = {digest}\nwindows_x64_binary_version = r2\n')
            sdk = expected_sdk(app)
            self.assertEqual(sdk['dll'], hashlib.sha256(b'sdk').hexdigest())
            root = app / 'build/windows/x64/runner/Debug'
            observed = {}
            for name in ('boohtacord_desktop.exe', 'data/flutter_assets/kernel_blob.bin',
                         'flutter_webrtc_plugin.dll', 'livekit_client_plugin.dll', 'libwebrtc.dll',
                         'boohta_deepfilter.dll', 'boohta_deepfilter_model.tar.gz'):
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                payload = b'sdk' if name == 'libwebrtc.dll' else name.encode()
                path.write_bytes(payload)
                observed[name] = hashlib.sha256(payload).hexdigest()
            self.assertEqual(capture_identity(app, sdk, observed)['files'], observed)
            for invalid in [None, {}, dict(observed, path='private'), dict(observed, **{'libwebrtc.dll': '0'*64})]:
                with self.assertRaises(RuntimeError):
                    capture_identity(app, sdk, invalid)
            (root / 'libwebrtc.dll').write_bytes(b'wrong')
            with self.assertRaises(RuntimeError):
                capture_identity(app, sdk, {**observed, 'libwebrtc.dll': hashlib.sha256(b'wrong').hexdigest()})
            (root / 'libwebrtc.dll').write_bytes(b'sdk')
            (root / 'livekit_client_plugin.dll').write_bytes(b'changed after the test')
            with self.assertRaises(RuntimeError):
                capture_identity(app, sdk, observed)
            archive.write_bytes(b'wrong archive')
            with self.assertRaises(RuntimeError):
                expected_sdk(app)
