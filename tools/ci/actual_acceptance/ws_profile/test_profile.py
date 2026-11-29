"""New WS coverage adds a bounded VM profile without relaxing existing gates."""
import unittest
from .. import catalog, plan, session
from ..test_validation import fixture
from ..validation import validate_result


class WSProfileTests(unittest.TestCase):
    def test_ws_changes_select_separate_profile_and_old_coverage(self):
        self.assertIn('ws-session', plan.PROFILES)
        for path in ('backend/internal/realtime/connect_session/http_handler.go',
                     'backend/internal/identity/authenticate_session/api/middleware.go'):
            self.assertEqual(plan.select([path])['profiles'], list(plan.PROFILES))
        self.assertEqual(plan.select(['tools/qa/ws_session/faults.py'])['profiles'], ['ws-session'])
        self.assertEqual(plan.select(['tools/qa/dependency_outage/run.py'])['profiles'], ['ws-session'])
        self.assertEqual(plan.select(['new-unowned/runtime'])['profiles'], list(plan.PROFILES))

    def test_new_report_and_budget_are_mandatory(self):
        self.assertEqual(catalog.REPORTS['ws-session'], ['.out/ws-session/report.json','.out/dependency-outage/report.json'])
        self.assertEqual(catalog.ROOTS['ws-session'], ['.out/ws-session','.out/dependency-outage'])
        self.assertEqual(catalog.LIMITS['ws-session'], 900)
        self.assertEqual(catalog.LIMITS['lifecycle'], 1500)
        self.assertEqual(catalog.LIMITS['next'], 1200)
        self.assertEqual(catalog.LIMITS['sfu'], 900)

    def test_headless_protocol_receipt_does_not_relax_ui_capture_gates(self):
        row = fixture()
        row.update(profile='ws-session', reports=[dict(path=p,sha256='c'*64) for p in catalog.REPORTS['ws-session']])
        validate_result(row, 'ws-session', 'a'*40, '123', '2')
        for profile in ('lifecycle', 'next'):
            row.update(profile=profile, reports=[dict(path=p, sha256='c'*64) for p in catalog.REPORTS[profile]])
            with self.assertRaises(ValueError):
                validate_result(row, profile, 'a'*40, '123', '2')

    def test_namespace_and_failure_identity_stay_strict(self):
        env = dict(GITHUB_RUN_ID='123', GITHUB_RUN_ATTEMPT='2', GITHUB_JOB='runtime', RUNNER_ENVIRONMENT='github-hosted')
        row = session.identity('a'*40, 'ws-session', env)
        self.assertEqual(row['profile'], 'ws-session')
        self.assertTrue(row['owner'].startswith('qa-client-'))
        row = fixture()
        row.update(profile='ws-session', reports=[dict(path=p,sha256='c'*64) for p in catalog.REPORTS['ws-session']])
        for key, value in [('owned_resources_removed', False), ('source_revision', 'd'*40),
                           ('reports', []), ('physical_acceptance', 'PASS')]:
            original = row[key];row[key] = value
            with self.assertRaises(ValueError):
                validate_result(row, 'ws-session', 'a'*40, '123', '2')
            row[key] = original

    def test_actual_report_policy_survives_the_unchanged_privacy_collector(self):
        import json
        import tempfile
        from pathlib import Path
        from tools.qa.ws_session.receipt import POLICY, validate
        from tools.qa.ws_session.test_receipt import fixture as cases
        from ..evidence import collect
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary); folder = root/'.out/ws-session'
            folder.mkdir(parents=True)
            report = dict(status='PASS', source_revision='a'*40, owned_resources_removed=True,
                          mocks=False, policy=POLICY, cases=validate(cases()))
            path = folder/'report.json'
            path.write_text(json.dumps(report), encoding='utf-8')
            extra=root/'.out/dependency-outage/report.json';extra.parent.mkdir(parents=True)
            from tools.qa.dependency_outage.test_receipt import fixture as fault_cases
            from tools.qa.dependency_outage.receipt import validate as fault_validate
            from tools.qa.dependency_outage.repeat import public_report
            load=public_report(dict(driver=dict(Routes=dict(session=dict(Count=1,Errors=0)))), 'd'*64)
            extra.write_text(json.dumps(dict(loads=[load],status='PASS',source_revision='a'*40,owned_resources_removed=True,mocks=False,cases=fault_validate(fault_cases()))),encoding='utf-8')
            result = collect(root, 'ws-session', 'a'*40, root/'public')
            self.assertEqual(len(result['reports']), 2)
            self.assertEqual(result['captures'], [])
            report['cookie'] = 'synthetic-secret-must-not-publish'
            path.write_text(json.dumps(report), encoding='utf-8')
            with self.assertRaises(ValueError):
                collect(root, 'ws-session', 'a'*40, root/'rejected')
