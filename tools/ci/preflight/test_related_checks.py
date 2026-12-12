import unittest
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from unittest.mock import patch

from tools.ci.preflight.related_checks import checks
from tools.verify.spec_traceability._fixtures import packet


class RelatedChecksTest(unittest.TestCase):
    def test_contract_fixture_failure_blocks_only_applicable_diff(self):
        with patch('tools.ci.preflight.related_checks.check') as run:
            run.return_value = {'status': 'FAIL', 'reason': 'missing fixture'}
            result = checks('.', ['contracts/openapi.yaml'])
            self.assertEqual(result['contracts']['status'], 'FAIL')
            self.assertEqual(result['traceability']['status'], 'N/A')
            self.assertIn('verify-contracts.ps1', ' '.join(run.call_args.args[1]))

    def test_repo_requirements_diffs_run_verifier_without_personal_brief(self):
        for path in ('backlog/tasks.yaml', 'docs/requirements/current.md', 'AGENTS.md', 'PROJECT_MANIFEST.md',
                     'START_AGENT.md', 'docs/specs/spec-voice-platform/SPEC.md',
                     'docs/adr/ADR-031-application-realtime-websocket.md',
                     'tools/verify/spec_traceability/run.py'):
            with self.subTest(path=path), patch('tools.ci.preflight.related_checks.check') as run:
                run.return_value = {'status': 'PASS'}
                result = checks('.', [path])
                self.assertEqual(result['traceability']['status'], 'PASS')
                self.assertIn('verify-spec-traceability.ps1', ' '.join(run.call_args.args[1]))

    def test_unrelated_diff_does_not_run_heavy_checks(self):
        with patch('tools.ci.preflight.related_checks.check') as run:
            result = checks('.', ['docs/readme.md'])
        self.assertEqual({v['status'] for v in result.values()}, {'N/A'})
        run.assert_not_called()

    @unittest.skipUnless(shutil.which('pwsh'), 'PowerShell is unavailable')
    def test_real_contract_verifier_rejects_missing_fixture(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            scripts = root / 'tools/verify/contracts'
            scripts.mkdir(parents=True)
            source = Path(__file__).resolve().parents[3] / 'tools/verify/contracts/verify-contracts.ps1'
            shutil.copyfile(source, scripts / source.name)
            contracts = root / 'contracts'
            contracts.mkdir()
            for name in ('openapi.yaml', 'realtime.schema.json', 'desktop-update-artifact.schema.json',
                         'client-release-catalog.schema.json'):
                (contracts / name).write_text('{}', encoding='utf-8')
            result = checks(root, ['contracts/client-update-evaluator.fixtures.json'])
            self.assertEqual(result['contracts']['status'], 'FAIL')
            output = subprocess.run(result['contracts']['command'], cwd=root, capture_output=True)
            self.assertIn(b'client-update-evaluator.fixtures.json', output.stderr)

    @unittest.skipUnless(shutil.which('pwsh'), 'PowerShell is unavailable')
    def test_real_traceability_verifier_rejects_missing_repo_source(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            scripts = root / 'tools/verify/spec_traceability'
            source = Path(__file__).resolve().parents[3] / 'tools/verify/spec_traceability'
            shutil.copytree(source, scripts, ignore=shutil.ignore_patterns('__pycache__'))
            manifest = packet(root)
            (root / manifest['baseline']).unlink()
            with patch.dict(os.environ, {'VOICE_PLATFORM_APPROVED_SPEC_PATH': ''}):
                result = checks(root, ['backlog/tasks.yaml'])
                self.assertEqual(result['traceability']['status'], 'FAIL')
                output = subprocess.run(result['traceability']['command'], cwd=root, capture_output=True)
            self.assertIn(b'mandatory source', output.stderr)


if __name__ == '__main__':
    unittest.main()
