"""Actual profiles must survive the real multi-archive fan-in boundary."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from tools.ci.component_receipts.history import archive_pattern
from ..plan import PROFILES
from ..catalog import REPORTS
from ..fan_in import verify_downloaded
from ..test_validation import fixture
from tools.qa.ws_session.receipt import POLICY, validate
from tools.qa.ws_session.test_receipt import fixture as cases


def make(root, profile, attempt='1'):
    folder = root/('actual-'+profile+'-'+'a'*40+'-123-'+attempt)/profile
    folder.mkdir(parents=True)
    row = fixture()
    row.update(profile=profile, run_attempt=attempt)
    row['port_namespace'] = 'disposable-github-hosted-vm/123/'+attempt+'/runtime/'+'b'*16
    if profile == 'ws-session':
        row.update(owner='qa-client-'+'e'*16,
                   port_namespace='disposable-github-hosted-vm/123/'+attempt+'/runtime/'+'e'*16)
    report = dict(status='PASS', source_revision='a'*40, owned_resources_removed=True,
                  mocks=False, policy=POLICY, cases=validate(cases()))
    raw = (json.dumps(report)+'\n').encode()
    row['reports'] = []
    for name in REPORTS[profile]:
        path = folder/'reports'/name.removeprefix('.out/')
        path.parent.mkdir(parents=True, exist_ok=True);path.write_bytes(raw)
        row['reports'].append(dict(path=name, sha256=hashlib.sha256(raw).hexdigest()))
    (folder/'result.json').write_text(json.dumps(row), encoding='utf-8')
    return folder


class HistoryTests(unittest.TestCase):
    def test_every_declared_actual_profile_has_a_strict_archive_name(self):
        pattern = archive_pattern('actual', 'a'*40, '123')
        for profile in PROFILES:
            with self.subTest(profile=profile):
                match = pattern.fullmatch('actual-'+profile+'-'+'a'*40+'-123-1')
                self.assertIsNotNone(match)
                self.assertEqual(match['profile'], profile)
        self.assertIsNone(pattern.fullmatch('actual-ws-session-private-'+'a'*40+'-123-1'))

    def test_ws_and_peer_archive_keep_their_original_attempt_and_integrity(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            make(root, 'sfu');folder = make(root, 'ws-session')
            verify_downloaded(root, ['sfu', 'ws-session'], 'a'*40, '123', '2', 'success')
            self.assertEqual(json.loads((folder/'result.json').read_text())['run_attempt'], '1')
            report = folder/'reports/ws-session/report.json'
            report.write_bytes(report.read_bytes()+b' ')
            with self.assertRaises(ValueError):
                verify_downloaded(root, ['sfu', 'ws-session'], 'a'*40, '123', '2', 'success')

    def test_unknown_source_run_future_attempt_missing_and_failed_runtime_stay_rejected(self):
        for case in ('source', 'run', 'future', 'missing', 'runtime'):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary).resolve()
                make(root, 'sfu')
                if case != 'missing':make(root, 'ws-session', '3' if case == 'future' else '1')
                with self.assertRaises(ValueError):
                    verify_downloaded(root, ['sfu', 'ws-session'],
                                      'b'*40 if case == 'source' else 'a'*40,
                                      '124' if case == 'run' else '123', '2',
                                      'failure' if case == 'runtime' else 'success')
