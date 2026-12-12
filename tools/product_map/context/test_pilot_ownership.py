"""Native focused tests for exact Web ownership of logout and event delivery (issue #875)."""
import json
import unittest
from pathlib import Path

from tools.product_map.catalog.curated import load_curated_catalog
from tools.product_map.impact.analyze import analyze

ROOT = Path(__file__).resolve().parents[3]
LOGOUT_COMPONENT = 'cmp.web.workspace_logout'
REALTIME_LIFECYCLE = 'cmp.web.realtime_connection_lifecycle'
UNKNOWN_CONTROL = 'backend/internal/pilot_ownership_probe/unclassified.go'
VOICE_ATTEMPT_OWNER = 'cmp.web.voice_attempt_owner'
VOICE_CONNECTION_COMPAT = 'cmp.web.voice_connection_compat'
VOICE_CONTROLLER = 'clients/web/src/voice/attempt_owner/controller.ts'
NOTIFICATION_PREFERENCE_STATE = 'cmp.web.notification_preference_state'
SESSION_COOKIE = 'cmp.web.session_cookie'
CHAT_SOCIAL_HINTS = 'cmp.web.chat_social_hints'
VOICE_RECOVERY_STATE = 'cmp.web.voice_recovery_state'
VOICE_ADMISSION_CLIENT = 'cmp.web.voice_admission_client'
VOICE_CONTROLLER_STATE = 'cmp.web.voice_controller_state'
NOTIFICATION_PREFERENCE_PATH = 'clients/web/src/notification/server_preferences/state.ts'
CHAT_SOCIAL_HINTS_PATH = 'clients/web/src/conversation/reactions/hints.ts'
VOICE_RECOVERY_STATE_PATH = 'clients/web/src/voice/connection_state/recovery.ts'
OWNED_PATHS = (
    ('clients/web/src/workspace/logout_flow.ts', LOGOUT_COMPONENT, 'auth.session'),
    ('clients/web/src/identity/clear_authenticated_state.ts', LOGOUT_COMPONENT, 'auth.session'),
    ('clients/web/src/realtime/realtime_event_delivery.ts', REALTIME_LIFECYCLE, 'realtime.recovery'),
    ('clients/web/src/voice/connection_lifecycle.ts', VOICE_CONNECTION_COMPAT, 'voice.attempt_ownership'),
    ('clients/web/src/identity/logout_client.ts', LOGOUT_COMPONENT, 'auth.session'),
    ('clients/web/src/notification/server_preferences/state.ts', NOTIFICATION_PREFERENCE_STATE, 'notifications.addressed_background_v1'),
    ('clients/web/src/conversation/reactions/hints.ts', CHAT_SOCIAL_HINTS, 'chat.text-dm'),
    ('clients/web/src/voice/connection_state/recovery.ts', VOICE_RECOVERY_STATE, 'voice.long_recovery'),
    ('clients/web/src/voice/disconnect_notice/state.ts', VOICE_RECOVERY_STATE, 'voice.long_recovery'),
    ('clients/web/src/voice/disconnect_recovery_reason.ts', VOICE_RECOVERY_STATE, 'voice.long_recovery'),
    ('clients/web/src/voice/voice_lease_revocation_reason.ts', VOICE_RECOVERY_STATE, 'voice.long_recovery'),
    ('clients/web/src/voice/admission_client.ts', VOICE_ADMISSION_CLIENT, 'voice.long_recovery'),
    ('clients/web/src/voice/controller_ownership/state.ts', VOICE_CONTROLLER_STATE, 'voice.attempt_ownership'),
    ('clients/web/src/voice/connection_state/join_error.ts', VOICE_CONTROLLER_STATE, 'voice.attempt_ownership'),
    ('clients/web/src/voice/voice_session.ts', VOICE_CONTROLLER_STATE, 'voice.attempt_ownership'),
    ('clients/web/src/voice/connection_state/media.ts', 'cmp.web.voice_media_binding', 'voice.controls'),
    ('clients/web/src/voice/connection_state/processing.ts', 'cmp.web.voice_media_binding', 'voice.controls'),
    ('clients/web/src/voice/connection_state/stats.ts', 'cmp.web.voice_media_binding', 'voice.controls'),
    ('clients/web/src/voice/screen_diagnostics.ts', 'cmp.web.screen_diagnostics_model', 'screen.diagnostics'),
    ('clients/web/src/telemetry/journey_intervals/runtime.ts', 'cmp.web.journey_intervals', 'telemetry.action.outcomes'),
)


class PilotOwnershipTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        registry = json.loads((ROOT / 'tools/qa/local_features/features.json').read_text(encoding='utf-8'))
        cls.curated = load_curated_catalog(ROOT, registry)

    def test_exact_path_selects_intended_component(self):
        for path, component, feature in OWNED_PATHS:
            with self.subTest(path=path, component=component, feature=feature):
                result = analyze([path], self.curated)
                self.assertIn(component, result['components'])
                self.assertIn(feature, result['direct_features'])
                self.assertNotIn(path, result['unclassified_runtime_paths'])
                self.assertNotIn(path, result['other_paths'])
                self.assertEqual(result['coverage'], 'INCOMPLETE')

    def test_logout_component_depends_on_realtime_lifecycle(self):
        component = next(item for item in self.curated['components'] if item['id'] == LOGOUT_COMPONENT)
        self.assertIn(REALTIME_LIFECYCLE, component['depends_on'])

    def test_voice_connection_compat_depends_on_attempt_owner(self):
        component = next(item for item in self.curated['components'] if item['id'] == VOICE_CONNECTION_COMPAT)
        self.assertIn(VOICE_ATTEMPT_OWNER, component['depends_on'])
        result = analyze([VOICE_CONTROLLER], self.curated)
        self.assertIn(VOICE_ATTEMPT_OWNER, result['components'])

    def test_notification_preference_state_reaches_auth_session(self):
        result = analyze([NOTIFICATION_PREFERENCE_PATH], self.curated)
        self.assertIn('auth.session', result['direct_features'])
        self.assertIn(NOTIFICATION_PREFERENCE_STATE, result['components'])
        logout = next(item for item in self.curated['components'] if item['id'] == LOGOUT_COMPONENT)
        self.assertIn(NOTIFICATION_PREFERENCE_STATE, logout['depends_on'])
        self.assertIn(SESSION_COOKIE, logout['depends_on'])
        auth_session = next(item for item in self.curated['features'] if item['id'] == 'auth.session')
        self.assertIn(LOGOUT_COMPONENT, auth_session['components'])
        self.assertIn(SESSION_COOKIE, auth_session['components'])

    def test_chat_social_hints_reach_realtime_recovery(self):
        result = analyze([CHAT_SOCIAL_HINTS_PATH], self.curated)
        self.assertIn('realtime.recovery', result['direct_features'])
        self.assertIn(CHAT_SOCIAL_HINTS, result['components'])
        lifecycle = next(item for item in self.curated['components'] if item['id'] == REALTIME_LIFECYCLE)
        self.assertIn(CHAT_SOCIAL_HINTS, lifecycle['depends_on'])
        store = next(item for item in self.curated['components'] if item['id'] == 'cmp.web.realtime_store')
        self.assertIn(REALTIME_LIFECYCLE, store['depends_on'])
        recovery = next(item for item in self.curated['features'] if item['id'] == 'realtime.recovery')
        self.assertIn('cmp.web.realtime_store', recovery['components'])

    def test_voice_recovery_state_reaches_attempt_ownership(self):
        result = analyze([VOICE_RECOVERY_STATE_PATH], self.curated)
        self.assertIn('voice.attempt_ownership', result['direct_features'])
        self.assertIn(VOICE_RECOVERY_STATE, result['components'])
        component = next(item for item in self.curated['components'] if item['id'] == VOICE_RECOVERY_STATE)
        self.assertIn('cmp.web.voice_recovery_telemetry', component['depends_on'])
        owner = next(item for item in self.curated['components'] if item['id'] == VOICE_ATTEMPT_OWNER)
        self.assertIn(VOICE_RECOVERY_STATE, owner['depends_on'])
        ownership = next(item for item in self.curated['features'] if item['id'] == 'voice.attempt_ownership')
        self.assertIn(VOICE_ATTEMPT_OWNER, ownership['components'])

    def test_unknown_runtime_path_stays_unclassified(self):
        result = analyze([UNKNOWN_CONTROL], self.curated)
        self.assertIn(UNKNOWN_CONTROL, result['unclassified_runtime_paths'])
        self.assertEqual(result['components'], [])
        self.assertEqual(result['direct_features'], [])
        self.assertEqual(result['coverage'], 'INCOMPLETE')


if __name__ == '__main__':
    unittest.main()
