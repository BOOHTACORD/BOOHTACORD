"""Validate the checked-in pair without network access."""
import importlib.util
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
SCRIPT = ROOT / "clients/web/artifacts/design-v2/generate-emoji-catalog.py"
SPEC = importlib.util.spec_from_file_location("emoji_catalog", SCRIPT)
catalog = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(catalog)


class CatalogTests(unittest.TestCase):
    def test_pinned_input_and_offline_parity(self):
        self.assertNotIn("/latest/", catalog.SOURCE)
        with patch("urllib.request.urlopen", side_effect=AssertionError("network")):
            catalog.check(catalog.TARGETS)

    def test_one_sided_or_matching_corruption_is_detected(self):
        with tempfile.TemporaryDirectory() as tmp:
            targets = [Path(tmp) / name for name in ("web", "flutter")]
            for target in targets:
                target.write_bytes(catalog.TARGETS[0].read_bytes())
            for target in targets:
                target.write_bytes(b"[]")
                with self.assertRaises(ValueError):
                    catalog.check(targets)

    def test_invalid_unicode_input_does_not_change_outputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            targets = [Path(tmp) / name for name in ("web", "flutter")]
            for target in targets:
                target.write_bytes(b"before")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                catalog.generate(b"invalid", targets)
            self.assertEqual([p.read_bytes() for p in targets], [b"before", b"before"])
