import fnmatch
import json
import tempfile
import subprocess
import unittest
from pathlib import Path
from .policy import local_api, covered_features, validate_selection, changed_paths
from .report import verdict
from .selection import native_targets

class PolicyTests(unittest.TestCase):
    def test_only_owned_https_api(self):
        self.assertEqual(local_api('https://localhost:4810/api/v1'), 'https://localhost:4810/api/v1')
        self.assertEqual(local_api('https://10.0.2.2:4810/api/v1'), 'https://10.0.2.2:4810/api/v1')
        for url in ['https://v.bootybay.ru/api/v1', 'http://localhost:4810/api/v1',
                    'https://localhost:4810@evil.test/api/v1', 'https://localhost:4810/api/v1?token=x']:
            with self.assertRaises(ValueError): local_api(url)

    def test_changed_feature_must_be_selected(self):
        catalog = {'voice': {'paths': ['clients/web/src/voice/*']},
                   'auth': {'paths': ['clients/flutter/lib/src/screens/auth*']}}
        self.assertEqual(covered_features(['clients/web/src/voice/VoiceDock.vue'],catalog), {'voice'})
        with self.assertRaises(ValueError):
            validate_selection(['clients/web/src/voice/VoiceDock.vue'],catalog,{'auth'})
        validate_selection(['clients/web/src/voice/VoiceDock.vue'],catalog,{'voice'})

    def test_tests_alone_do_not_complete_visual_acceptance(self):
        self.assertEqual(verdict([{'status':'PASS'}],0), 'NOT_RUN_VISUAL')
        self.assertEqual(verdict([{'status':'PASS'}],4), 'REVIEW_REQUIRED')
        self.assertEqual(verdict([{'status':'FAIL'}],4), 'FAIL')
        self.assertEqual(verdict([{'status':'BLOCKED'}],4), 'BLOCKED')
        self.assertEqual(verdict([],4), 'NOT_RUN')

    def test_new_untracked_feature_cannot_bypass_coverage(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            def git(*args):
                subprocess.run(['git',*args],cwd=root,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            git('init','-q')
            (root/'README').write_text('fixture')
            git('add','README')
            git('-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-qm','fixture')
            new=root/'clients/web/src/new_feature/view.ts'
            new.parent.mkdir(parents=True);new.write_text('export {}')
            paths=changed_paths(root,'HEAD')
            self.assertIn('clients/web/src/new_feature/view.ts',paths)
            with self.assertRaises(ValueError):validate_selection(paths,{},set())

class RegistryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = Path(__file__).resolve().parents[3]
        cls.catalog = json.loads(Path(__file__).with_name('features.json').read_text(encoding='utf-8'))
        paths = subprocess.check_output(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], cwd=cls.root)
        cls.sources = set(paths.decode('utf-8').split('\0')) - {''}

    def test_complete_client_index_and_live_patterns(self):
        # fnmatch.filter matches the platform case and separator handling of covered_features.
        missing = {path for path in self.sources if path.startswith(('clients/web/src/', 'clients/flutter/lib/'))}
        self.assertTrue(missing)
        stale = []
        for feature, entry in self.catalog.items():
            for pattern in entry['paths']:
                if any(char in pattern for char in '*?['):
                    matches = fnmatch.filter(self.sources, pattern)
                else:
                    matches = [pattern] if pattern in self.sources else []
                if not matches:
                    stale.append((feature, pattern))
                missing.difference_update(matches)
        self.assertEqual((sorted(missing), stale), ([], []))

    def test_native_targets_and_suites_resolve(self):
        for feature, entry in self.catalog.items():
            for config in entry['web']:
                self.assertTrue('clients/web/' + config in self.sources, (feature, config))
            for test in entry['flutter']:
                path = 'clients/flutter/' + test
                if test.endswith('/'):
                    self.assertTrue(any(p.startswith(path) and p.endswith('_test.dart') for p in self.sources), path)
                else:
                    self.assertTrue(path in self.sources, (feature, path))
            for platform in ('android', 'ios'):
                for target in native_targets(self.catalog, [feature], platform):
                    self.assertTrue('clients/flutter/' + target in self.sources, (feature, target))

    def test_notification_sources_select_unread_dispatch_regression(self):
        for path in (
            'clients/flutter/lib/src/app/composition/realtime.dart',
            'clients/flutter/lib/src/features/realtime/dispatch/conversation_events.dart',
            'clients/flutter/lib/src/features/realtime/dispatch/workspace.dart',
            'clients/flutter/lib/src/features/notifications/message_events/controller.dart',
        ):
            with self.subTest(path=path):
                selected = covered_features([path], self.catalog)
                self.assertIn('notifications', selected)
                with self.assertRaises(ValueError):
                    validate_selection([path], self.catalog, selected - {'notifications'})
        self.assertIn('test/notifications/unread_dispatch_test.dart', self.catalog['notifications']['flutter'])

    def test_renamed_or_new_source_requires_a_matching_scenario(self):
        for source, expected in [('clients/web/src/authorization/permission_client.ts', 'admin'),
                                 ('clients/flutter/lib/src/screens/admin_screen.dart', 'admin')]:
            selected = covered_features([source], self.catalog)
            self.assertIn(expected, selected)
            validate_selection([source], self.catalog, selected)
            with self.assertRaises(ValueError):
                validate_selection([source], self.catalog, selected - {expected})
            renamed = source.split('/src/')[0] + '/src/unassigned/' + source.rsplit('/', 1)[1]
            with self.assertRaisesRegex(ValueError, 'Uncovered changes'):
                validate_selection([source, renamed], self.catalog, set(self.catalog))


if __name__ == '__main__': unittest.main()
