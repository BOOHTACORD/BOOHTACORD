import copy
import unittest
from tools.build.client_identity import ROOT, load
from tools.release.client_updates.catalog import load as catalog
from . import plan


class SyncTest(unittest.TestCase):
    def setUp(self):
        self.catalog = catalog(ROOT / plan.PATH)
        self.web = load("web")
        self.before = copy.deepcopy(self.catalog)

    def test_current_and_idempotent(self):
        self.assertEqual(plan.update(self.catalog, self.web, {}, '2026-01-01T00:00:00Z'), self.before)

    def test_preserves_other_targets_and_detects_conflicts(self):
        old = plan.entry(self.catalog, "web", "any")["target"]
        web = dict(self.web, version='1.5.0', release_order=old["release_order"]+1, release_id='next-web')
        new = plan.update(self.catalog, web, {}, '2026-01-01T00:00:00Z')
        self.assertEqual(new["catalog_revision"], self.before["catalog_revision"]+1)
        self.assertEqual(new['entries'][1:], self.before['entries'][1:])
        self.assertEqual(plan.entry(new, 'web', 'any')['target']['version'], '1.5.0')
        for change in [dict(release_order=1), dict(version='9.9.9'), dict(release_id='other')]:
            with self.assertRaises(ValueError):
                plan.update(new, dict(web, **change), {}, '2026-01-01T00:00:00Z')

    def test_does_not_replace_signed_update_or_reenable_withdrawn_client(self):
        for key in ['signed', 'withdrawn']:
            doc = copy.deepcopy(self.catalog)
            row = plan.entry(doc, 'macos', 'arm64')
            if key == 'signed':
                row['target']['install_artifact'] = {'signed':True}
            else:
                row.update(state='unconfigured', target=None)
            with self.assertRaises(ValueError):
                plan.update(doc, self.web, {'macos': dict(release_id='macos-next', release_order=999,
                    version='2.0.0', native_build='501', published_at='2026-12-01T00:00:00Z')}, '2026-01-01T00:00:00Z')

    def test_same_identity_cannot_point_to_another_action(self):
        target = plan.entry(self.catalog, 'web', 'any')['target']
        target['action'] = dict(kind='open_download_page', url='https://example.org')
        with self.assertRaises(ValueError):
            plan.update(self.catalog, self.web, {}, '2026-01-01T00:00:00Z')
