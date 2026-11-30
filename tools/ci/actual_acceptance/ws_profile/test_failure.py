import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from tools.ci.actual_acceptance.evidence import collect_failure


class FailurePublicationTests(unittest.TestCase):
    def test_copies_only_source_bound_finite_metadata_from_failed_controller(self):
        with TemporaryDirectory() as directory:
            root=Path(directory); public=root/'public';public.mkdir()
            report=root/'.out/dependency-outage/report.json';report.parent.mkdir(parents=True)
            report.write_text(json.dumps(dict(status='FAIL',source_revision='a'*40,
                stage='database',failure_type='ValueError',cases=[],
                password='private-input',message='private-error')),encoding='utf-8')
            with patch('tools.ci.actual_acceptance.ws_profile.failure.subprocess.check_output',return_value='a'*40):
                self.assertEqual(collect_failure(root,'ws-session',public),['dependency-failure.json'])
            result=json.loads((public/'dependency-failure.json').read_text())
            self.assertEqual(result['status'],'FAIL')
            self.assertEqual(result['stage'],'database')
            self.assertNotIn('private',json.dumps(result))

    def test_missing_failed_report_is_not_fabricated_and_wrong_source_is_rejected(self):
        with TemporaryDirectory() as directory:
            root=Path(directory);public=root/'public';public.mkdir()
            self.assertEqual(collect_failure(root,'ws-session',public),[])
            report=root/'.out/dependency-outage/report.json';report.parent.mkdir(parents=True)
            report.write_text(json.dumps(dict(status='FAIL',source_revision='b'*40)),encoding='utf-8')
            with patch('tools.ci.actual_acceptance.ws_profile.failure.subprocess.check_output',return_value='a'*40):
                with self.assertRaises(ValueError):collect_failure(root,'ws-session',public)
            self.assertFalse((public/'dependency-failure.json').exists())
