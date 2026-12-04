"""Issue 835 runtime paths must map to their actual product capabilities."""
import json
import unittest
from pathlib import Path

from tools.product_map.catalog.curated import load_curated_catalog
from tools.product_map.impact.analyze import analyze


class Issue835OwnershipTest(unittest.TestCase):
    def test_new_runtime_paths_have_matching_features(self):
        root = Path(__file__).resolve().parents[3]
        registry = json.loads((root / 'tools/qa/local_features/features.json').read_text(encoding='utf-8'))
        catalog = load_curated_catalog(root, registry)
        groups = {
            'realtime.recovery': [
                'clients/flutter/lib/src/features/realtime/lifecycle/event_validation/maintenance_payload.dart',
                'clients/flutter/lib/src/features/realtime/lifecycle/event_validation/new_envelope.dart',
                'clients/flutter/lib/src/features/realtime/lifecycle/event_validation/resync_payload.dart',
                'clients/flutter/lib/src/features/realtime/lifecycle/event_validation/roster_payload.dart',
                'clients/flutter/lib/src/features/realtime/lifecycle/telemetry/attempt.dart',
                'clients/flutter/lib/src/features/realtime/lifecycle/telemetry/recovery_duration.dart',
                'clients/web/src/realtime/connection_lifecycle/attempt_flow.ts',
                'clients/web/src/realtime/connection_lifecycle/delivery_failure.ts',
                'clients/web/src/realtime/connection_lifecycle/socket_envelope.ts',
            ],
            'chat.text-dm': [
                'backend/internal/chat/advance_text_channel_read_cursor/api/unavailable_telemetry.go',
                'clients/web/src/conversation/context_position/text_restore.ts',
                'clients/web/src/conversation/search_target_navigation/controller.ts',
            ],
            'screen.diagnostics': ['backend/internal/media/screen_telemetry_relay/metrics.go'],
            'voice.controls': [
                'backend/internal/observability/ingest_client_traces/voice_audio/noise.go',
                'clients/flutter/lib/src/services/native_noise_telemetry.dart',
                'clients/web/src/voice/noise_suppression/telemetry.ts',
            ],
            'telemetry.privacy': ['clients/web/src/telemetry/request_filter.ts'],
        }
        for feature, paths in groups.items():
            for path in paths:
                with self.subTest(path=path):
                    result = analyze([path], catalog)
                    self.assertIn(feature, result['direct_features'])
                    self.assertEqual(result['unclassified_runtime_paths'], [])
