"""Check both sides of each ownership link added in the #1043 candidate."""
import json
from pathlib import Path
import unittest

from tools.product_map.catalog.curated import load_curated_catalog
from tools.product_map.impact.analyze import analyze
from tools.product_map.ownership.new_paths import classify_new_paths


class AuditOwnershipTest(unittest.TestCase):
    def test_candidate_files_resolve_to_the_component_they_exercise(self):
        root = Path(__file__).resolve().parents[3]
        registry = json.loads((root / 'tools/qa/local_features/features.json').read_text('utf-8'))
        catalog = load_curated_catalog(root, registry)
        cases = {
            'product-support-public-github': [
                'backend/internal/support/bridge/repair.go',
                'backend/internal/support/bridge/receive.go',
                'backend/internal/support/bridge/publish.go',
            ],
            'notifications.addressed_background_v1': [
                'clients/flutter/lib/src/features/notifications/mobile_driver/firebase_source.dart',
                'clients/flutter/lib/src/features/notifications/remote_lifecycle/tap.dart',
                'clients/flutter/lib/src/features/notifications/mobile_driver/initialize.dart',
            ],
            'auth.session': [
                'clients/flutter/lib/src/features/session/startup/native_startup.dart',
                'clients/flutter/lib/main.dart',
            ],
            'navigation.search': [
                'clients/web/src/search/context_timeline/late_delete.cases.ts',
                'clients/web/src/search/search_context_controller.ts',
            ],
            'voice.participant_volume_local': [
                'clients/web/src/voice/participant_volume/transfer.cases.ts',
                'clients/web/src/voice/participant_volume/document.ts',
                'clients/web/src/voice/participant_volume/preferences.ts',
            ],
            'screen.viewer.compact_participants': [
                'clients/web/src/voice/screen_preview/reader_polling.cases.ts',
                'clients/web/src/voice/screen_preview/reader.ts',
                'clients/web/src/voice/screen_preview/reader_visibility_control.ts',
            ],
        }
        for feature, paths in cases.items():
            for path in paths:
                with self.subTest(path=path):
                    self.assertEqual(classify_new_paths([], [path], catalog), [])
                    self.assertIn(feature, analyze([path], catalog)['direct_features'])
