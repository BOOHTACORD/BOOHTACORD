"""Scenario ownership follows the producer domain, not the legacy prefix."""
import unittest

from tools.observability.signal_catalog.scenarios import scenario
from tools.observability.signal_catalog.build import build


class ScenarioClassificationTest(unittest.TestCase):
    def test_product_scenarios_and_limits_are_explicit(self):
        catalog = build()
        required = {'auth', 'profile', 'messages', 'attachments', 'search', 'social', 'admin', 'voice', 'screen', 'presence', 'desktop_update', 'telemetry', 'database', 'storage', 'livekit', 'realtime', 'usage'}
        self.assertEqual({s['id'] for s in catalog['scenarios']}, required)
        self.assertTrue(catalog['boundaries']['sampled_tables_are_not_counters'])
        self.assertIn('NOT_RUN', catalog['boundaries']['runtime_evidence'])

    def test_login_admission_is_auth_even_with_voice_platform_prefix(self):
        self.assertEqual(scenario('voice_platform_login_admission_seconds',
                                  'backend/internal/identity/admit_login/budget.go'), 'auth')

    def test_voice_events_remain_voice(self):
        self.assertEqual(scenario('app.voice.deafen.updated'), 'voice')

    def test_operational_http_and_maintenance_are_not_messages_or_voice(self):
        self.assertEqual(scenario('boohtacord.incident.operational.duration',
                                  'backend/internal/observability/observe_http_requests/export.go'), 'telemetry')
        self.assertEqual(scenario('voice_platform_maintenance_observer_reads_total',
                                  'backend/internal/observability/http_metrics/maintenance_read.go'), 'telemetry')

    def test_voice_members_and_streams_are_not_screen_streams(self):
        path = 'backend/internal/observability/http_metrics/voice_media.go'
        self.assertEqual(scenario('voice_platform_voice_participants_active', path), 'voice')
        self.assertEqual(scenario('voice_platform_voice_streams_active', path), 'voice')
        self.assertEqual(scenario('voice_platform_voice_screen_streams_active', path), 'screen')

    def test_generic_events_do_not_claim_message_outcomes(self):
        self.assertEqual(scenario('app.http.cancelled'), 'telemetry')
        self.assertEqual(scenario('app.server.stage'), 'telemetry')

    def test_voice_credentials_are_not_screen_only(self):
        self.assertEqual(scenario('voice.credential.server',
                                  'backend/internal/media/issue_livekit_credential/service.go'), 'voice')

    def test_profile_events_are_not_message_outcomes(self):
        for name in ('app.profile.updated', 'app.profile.avatar.changed', 'app.profile.avatar.deleted'):
            self.assertEqual(scenario(name), 'profile')
        self.assertEqual(scenario('app.profile.password_changed'), 'auth')
