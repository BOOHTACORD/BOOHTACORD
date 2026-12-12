import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from . import run
from .run import catalog_capture_plan, viewport_profile


class ViewportProfileTests(unittest.TestCase):
    def test_mobile_profile_matches_reference_css_viewport_and_touch_surface(self):
        self.assertEqual(viewport_profile(393), {
            'name': 'mobile-393x852',
            'width': 393,
            'height': 852,
            'is_mobile': True,
            'device_scale_factor': 3,
            'has_touch': True,
        })

    def test_mobile_profile_matches_issue_290_reference_viewport(self):
        self.assertEqual(viewport_profile(390), {
            'name': 'mobile-390x844',
            'width': 390,
            'height': 844,
            'is_mobile': True,
            'device_scale_factor': 3,
            'has_touch': True,
        })

    def test_tablet_and_desktop_profiles_keep_explicit_target_heights(self):
        self.assertEqual(viewport_profile(1024), {
            'name': 'tablet-1024x768',
            'width': 1024,
            'height': 768,
            'is_mobile': False,
            'device_scale_factor': 1,
            'has_touch': False,
        })
        self.assertEqual(viewport_profile(1440), {
            'name': 'desktop-1440x900',
            'width': 1440,
            'height': 900,
            'is_mobile': False,
            'device_scale_factor': 2,
            'has_touch': False,
        })

    def test_unsupported_width_is_rejected(self):
        with self.assertRaises(ValueError):
            viewport_profile(391)


class CatalogCapturePlanTests(unittest.TestCase):
    def test_mobile_plan_covers_navigation_channel_and_touch_message_actions(self):
        self.assertEqual(catalog_capture_plan(393), [
            ('M01', 'navigation-overlay.png'),
            ('M02', 'channel-text.png'),
            ('M03', 'channel-text-actions.png'),
            ('M22', 'voice-prejoin.png'),
            ('M23', 'channel-log.png'),
        ])

    def test_desktop_plan_covers_channel_message_actions_and_dm_list(self):
        self.assertEqual(catalog_capture_plan(1440), [
            ('D01', 'channel-text.png'),
            ('D02', 'channel-text-actions.png'),
            ('D03', 'dm-list.png'),
            ('D15', 'voice-prejoin.png'),
            ('D18', 'channel-log.png'),
        ])

    def test_non_catalog_viewports_do_not_claim_source_sized_captures(self):
        self.assertEqual(catalog_capture_plan(390), [])
        self.assertEqual(catalog_capture_plan(1024), [])


class HandoffJsonEncodingTests(unittest.TestCase):
    def test_read_handoff_json_decodes_utf8_handoff_with_cyrillic(self):
        payload = {'guild_name': 'Автономная гильдия', 'synthetic_member': 'Иван', 'initial': 'И'}
        with tempfile.TemporaryDirectory() as temporary:
            handoff = Path(temporary) / 'private.json'
            handoff.write_bytes(json.dumps(payload, ensure_ascii=False).encode('utf-8'))
            data = run.read_handoff_json(handoff)
        self.assertEqual(data, payload)
        self.assertEqual(data['initial'], 'И')

    def test_read_handoff_json_selects_utf8_encoding_explicitly(self):
        # A locale-dependent read also succeeds on UTF-8-default hosts, so the
        # explicit encoding choice is pinned through the real Path.read_text.
        real_read_text = Path.read_text
        observed = []

        def spying_read_text(path, *args, **kwargs):
            observed.append((args, kwargs))
            return real_read_text(path, *args, **kwargs)

        payload = {'synthetic_member': 'Иван'}
        with tempfile.TemporaryDirectory() as temporary:
            handoff = Path(temporary) / 'handoff.json'
            handoff.write_bytes(json.dumps(payload, ensure_ascii=False).encode('utf-8'))
            with mock.patch.object(Path, 'read_text', spying_read_text):
                data = run.read_handoff_json(handoff)
        self.assertEqual(data['synthetic_member'], 'Иван')
        self.assertTrue(observed, 'helper must read the handoff through Path.read_text')
        for args, kwargs in observed:
            encoding = kwargs.get('encoding', args[0] if args else None)
            self.assertEqual(encoding, 'utf-8', 'handoff read must select UTF-8 explicitly')


if __name__ == '__main__':
    unittest.main()
