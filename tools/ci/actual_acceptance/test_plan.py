"""Every critical area selects actual runtime coverage; unknown changes select all."""
import unittest
from fnmatch import fnmatchcase
from . import plan


class PlanTests(unittest.TestCase):
    def test_project_manifest_uses_existing_global_policy_profiles(self):
        result = plan.select(['PROJECT_MANIFEST.md'])
        self.assertEqual(result, plan.select(['AGENTS.md']))
        self.assertFalse(result['uncertain'])

    def test_critical_areas_and_explicit_non_runtime_documentation(self):
        for path in ('backend/internal/identity/login.go','backend/internal/authorization/acl.go',
                     'backend/internal/chat/dm.go','clients/web/src/voice/room.ts','clients/web/src/conversation/chat.ts',
                     'clients/flutter/lib/src/features/updates/desktop/controller.dart','contracts/openapi.yaml'):
            with self.subTest(path=path):self.assertTrue(plan.select([path])['profiles'])
        self.assertEqual(plan.select(['docs/contributing.md'])['profiles'],[])
        product_catalog = plan.select(['product-map/features/realtime/core.yaml'])
        self.assertEqual(product_catalog['profiles'],[])
        self.assertEqual(product_catalog['release_required'],[])
        self.assertEqual(product_catalog['physical_required'],[])
        self.assertFalse(product_catalog['uncertain'])
        self.assertEqual(plan.select(['tools/qa/local_features/features.json'])['profiles'],[])
        for path in ('tools/qa/critical_client_acceptance/issue785_android_flutter_uplink_pair.py',
                     'tools/qa/critical_client_acceptance/test_issue785_android_flutter_uplink_pair.py',
                     'tools/ci/select_changes/dependencies.json',
                     'tools/ci/select_changes/test_routing.py',
                     'tools/ci/actual_acceptance/plan-v1.json',
                     'tools/ci/actual_acceptance/test_plan.py',
                     'tools/verify/livekit_network_config/check.py'):
            with self.subTest(path=path):
                result = plan.select([path])
                self.assertEqual(result['profiles'], [])
                self.assertEqual(result['release_required'], [])
                self.assertEqual(result['physical_required'], [])
                self.assertFalse(result['uncertain'])
        self.assertEqual(plan.select(['new-unknown/file'])['profiles'],list(plan.PROFILES))
        self.assertEqual(plan.select(None)['profiles'],list(plan.PROFILES))
        self.assertTrue(plan.select(['clients/flutter/lib/src/features/updates/desktop/controller.dart'])['release_required'])

    def test_auth_acl_dm_and_media_have_no_special_case_hole(self):
        for path in ('backend/internal/identity/reset/main.go','backend/internal/authorization/main.go',
                     'backend/internal/chat/list_direct_message_history/a.go','backend/internal/media/publish/a.go'):
            self.assertEqual(plan.select([path])['profiles'],list(plan.PROFILES))
        self.assertIn('next',plan.select(['clients/web/src/direct_message/history.ts'])['profiles'])
        self.assertIn('sfu',plan.select(['clients/web/src/screen/dialog.vue'])['profiles'])

class ExplainTests(unittest.TestCase):
    def _check(self, paths):
        default = plan.select(paths)
        result = plan.select(paths, explain=True)
        self.assertNotIn('explanation', default)
        self.assertEqual({k: v for k, v in result.items() if k != 'explanation'}, default)
        explanation = result['explanation']
        document, _ = plan.document()
        self.assertEqual(set(explanation), {'profiles', 'release_required', 'physical_required'})
        self.assertEqual(list(explanation['profiles']), list(plan.PROFILES))
        self.assertEqual(set(explanation['release_required']), set(document['release_gates']))
        self.assertEqual(set(explanation['physical_required']), set(document['physical_gates']))
        for key, entries in explanation.items():
            for check, entry in entries.items():
                self.assertEqual(entry['selected'], check in default[key])
                records = entry['sources']
                self.assertEqual(records, sorted(records, key=lambda r: (r['path'], r['pattern'] or '')))
                self.assertEqual(len(records), len({(r['path'], r['pattern']) for r in records}))
                for record in records:
                    self.assertEqual(set(record), {'path', 'pattern', 'map_sha256'})
                    self.assertEqual(record['map_sha256'], default['map_sha256'])
                    self.assertIsInstance(record['path'], str)
                    self.assertTrue(record['pattern'] is None or fnmatchcase(record['path'], record['pattern']))
                if default['uncertain']:
                    self.assertTrue(entry['reason'].startswith('conservative: '))
                else:
                    self.assertEqual(entry['reason'], 'matching plan rule' if entry['selected'] else 'no matching rule')
        return default, explanation
    def test_narrow_web_profile_shows_first_match_sources(self):
        path = 'clients/web/src/direct_message/history.ts'
        _, explanation = self._check([path])
        entry = explanation['profiles']['next']
        self.assertTrue(entry['selected'])
        self.assertEqual(entry['reason'], 'matching plan rule')
        self.assertEqual([r['path'] for r in entry['sources']], [path])
        self.assertIsInstance(entry['sources'][0]['pattern'], str)

    def test_docs_scope_explains_zero_checks(self):
        result = plan.select(['docs/contributing.md'])
        self.assertEqual((result['profiles'], result['release_required'], result['physical_required']), ([], [], []))
        self.assertFalse(result['uncertain'])
        _, explanation = self._check(['docs/contributing.md'])
        for key in explanation:
            for entry in explanation[key].values():
                self.assertFalse(entry['selected'])
                self.assertEqual(entry['reason'], 'no matching rule')
                self.assertEqual(entry['sources'], [])

    def test_flutter_deploy_mixed_scope_covers_all_three_categories(self):
        explanation = self._check(['clients/flutter/lib/src/features/updates/desktop/controller.dart',
                                   'deploy/compose.yaml'])[1]
        for key in ('profiles', 'release_required', 'physical_required'):
            self.assertTrue(any(e['selected'] for e in explanation[key].values()))

    def test_unknown_and_invalid_string_paths_explain_the_trigger(self):
        for path in ('new-unknown/file', '/absolute/runtime.conf', '../escape/runtime.conf'):
            default, explanation = self._check([path])
            for key in explanation:
                for entry in explanation[key].values():
                    self.assertTrue(entry['selected'])
                    self.assertEqual(entry['reason'], 'conservative: invalid or unmapped path')
                    self.assertEqual(entry['sources'], [{'path': path, 'pattern': None,
                                                         'map_sha256': default['map_sha256']}])

    def test_absent_and_non_string_inputs_keep_unrendered_wide_fallback(self):
        cases = ((None, 'conservative: input absent'), ([123], 'conservative: non-string path'),
                 ([{'path': 'x'}], 'conservative: non-string path'), ([None], 'conservative: non-string path'))
        for paths, reason in cases:
            default, explanation = self._check(paths)
            self.assertTrue(default['uncertain'])
            for key in explanation:
                for entry in explanation[key].values():
                    self.assertTrue(entry['selected'])
                    self.assertEqual(entry['reason'], reason)
                    self.assertEqual(entry['sources'], [])
