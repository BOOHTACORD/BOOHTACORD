"""Preserve the public process contract while internal validation moves."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from ._fixtures import packet

HEADER = 'Traceability PASS (source availability / provenance / ID coverage only):\n'


class EntrypointsTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='requirements packet ')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.scripts = self.root / 'tools/verify/spec_traceability'
        shutil.copytree(Path(__file__).parent, self.scripts,
                        ignore=shutil.ignore_patterns('__pycache__'))
        packet(self.root)
        self.env = dict(os.environ)
        self.env.pop('VOICE_PLATFORM_APPROVED_SPEC_PATH', None)
        index = json.loads((self.root / 'backlog/approved-requirements.json').read_text())
        self.expected = {
            'revision': '2026-11-30.1', 'requirement_count': 39, 'capability_count': 10,
            'normative_documents': 1, 'baseline_sha256': index['source_sha256'],
            'decision_count': 1, 'legacy_provenance': 'not requested',
            'semantic_approval': 'not attested by this check',
        }

    def assert_report(self, result):
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stderr, '')
        self.assertEqual(result.stdout, HEADER + json.dumps(self.expected, indent=2) + '\n')

    def test_python_success_and_failure_process_contract(self):
        command = [sys.executable, '-m', 'tools.verify.spec_traceability.run']
        result = subprocess.run(command, cwd=self.root, env=self.env,
                                text=True, capture_output=True, timeout=20)
        self.assert_report(result)
        self.env['VOICE_PLATFORM_APPROVED_SPEC_PATH'] = str(self.root / 'missing.md')
        result = subprocess.run(command, cwd=self.root, env=self.env,
                                text=True, capture_output=True, timeout=20)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, '')
        self.assertEqual(result.stderr,
                         'Traceability FAIL: Explicit legacy provenance file is unavailable\n')

    @unittest.skipUnless(shutil.which('pwsh'), 'PowerShell is unavailable')
    def test_powershell_outside_root_restores_cwd_and_preserves_output(self):
        outside = self.root / 'outside'
        outside.mkdir()
        wrapper = outside / 'invoke.ps1'
        wrapper.write_text("param([string]$Entry)\n$ErrorActionPreference = 'Stop'\n"
                           "$before = (Get-Location).Path\n& $Entry\n"
                           "if ((Get-Location).Path -ne $before) { throw 'cwd changed' }\n",
                           encoding='utf-8')
        result = subprocess.run(['pwsh', '-NoProfile', '-File', str(wrapper), '-Entry',
                                 str(self.scripts / 'verify-spec-traceability.ps1')],
                                cwd=outside, env=self.env, text=True, capture_output=True, timeout=20)
        self.assert_report(result)
