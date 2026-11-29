"""New Uploads coverage adds a bounded VM profile without relaxing existing gates."""
import unittest
from .. import catalog, plan, session
from ..test_validation import fixture
from ..validation import validate_result


class UploadsProfileTests(unittest.TestCase):
    def test_upload_changes_select_separate_profile_and_old_coverage(self):
        self.assertIn('uploads-access', plan.PROFILES)
        for path in ('backend/internal/storage/authorize_upload_commit/session.go',
                     'backend/internal/identity/authenticate_session/api/middleware.go'):
            self.assertEqual(plan.select([path])['profiles'], list(plan.PROFILES))
        self.assertEqual(plan.select(['tools/qa/uploads_access/revocation.py'])['profiles'], ['uploads-access'])
        self.assertEqual(plan.select(['new-unowned/runtime'])['profiles'], list(plan.PROFILES))

    def test_new_report_and_budget_are_mandatory(self):
        self.assertEqual(catalog.REPORTS['uploads-access'], ['.out/uploads-access/report.json'])
        self.assertEqual(catalog.ROOTS['uploads-access'], ['.out/uploads-access'])
        self.assertEqual(catalog.LIMITS['uploads-access'], 1800)
        self.assertEqual(catalog.LIMITS['lifecycle'], 1500)
        self.assertEqual(catalog.LIMITS['next'], 1200)
        self.assertEqual(catalog.LIMITS['sfu'], 900)

    def test_headless_protocol_receipt_does_not_relax_ui_capture_gates(self):
        row = fixture()
        row.update(profile='uploads-access', reports=[dict(path='.out/uploads-access/report.json', sha256='c'*64)])
        validate_result(row, 'uploads-access', 'a'*40, '123', '2')
        for profile in ('lifecycle', 'next'):
            row.update(profile=profile, reports=[dict(path=p, sha256='c'*64) for p in catalog.REPORTS[profile]])
            with self.assertRaises(ValueError):
                validate_result(row, profile, 'a'*40, '123', '2')

    def test_namespace_and_failure_identity_stay_strict(self):
        env = dict(GITHUB_RUN_ID='123', GITHUB_RUN_ATTEMPT='2', GITHUB_JOB='runtime', RUNNER_ENVIRONMENT='github-hosted')
        row = session.identity('a'*40, 'uploads-access', env)
        self.assertEqual(row['profile'], 'uploads-access')
        self.assertTrue(row['owner'].startswith('qa-client-'))
        row = fixture()
        row.update(profile='uploads-access', reports=[dict(path='.out/uploads-access/report.json', sha256='c'*64)])
        for key, value in [('owned_resources_removed', False), ('source_revision', 'd'*40),
                           ('reports', []), ('physical_acceptance', 'PASS')]:
            original = row[key];row[key] = value
            with self.assertRaises(ValueError):
                validate_result(row, 'uploads-access', 'a'*40, '123', '2')
            row[key] = original

    def test_actual_report_policy_survives_the_unchanged_privacy_collector(self):
        import json
        import tempfile
        from pathlib import Path
        from tools.qa.uploads_access.receipt import POLICY, validate
        from tools.qa.uploads_access.test_receipt import fixture as cases
        from ..evidence import collect
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary); folder = root/'.out/uploads-access'
            folder.mkdir(parents=True)
            report = dict(status='PASS', source_revision='a'*40, owned_resources_removed=True,
                          mocks=False, policy=POLICY, cases=validate(cases()))
            path = folder/'report.json'
            path.write_text(json.dumps(report), encoding='utf-8')
            result = collect(root, 'uploads-access', 'a'*40, root/'public')
            self.assertEqual(len(result['reports']), 1)
            self.assertEqual(result['captures'], [])
            report['cookie'] = 'synthetic-secret-must-not-publish'
            path.write_text(json.dumps(report), encoding='utf-8')
            with self.assertRaises(ValueError):
                collect(root, 'uploads-access', 'a'*40, root/'rejected')
