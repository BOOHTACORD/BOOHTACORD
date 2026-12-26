"""Negative controls use synthetic data only, never raw native content."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from . import captures, scenario_evidence
from .test_captures import identity, PNG
from tools.ci.flutter_gates.scenario_inventory import geometry, STATES, FILES


def populate(directory, source, keys=STATES):
    for key in keys:
        platform, viewport, dpr, scale = geometry(key)
        common = {'checkpoint': key, 'source_revision': source['source_revision']}
        node = {'parent': -1, 'label': None, 'role': 'none',
                'focused': False, 'button': False, 'tap': False, 'enabled': False}
        parts = {
            'png': PNG[:16] + b''.join((side * dpr).to_bytes(4, 'big') for side in viewport) + PNG[24:],
            'actions.json': json.dumps({**common, 'actions': [*scenario_evidence.expected_steps(key, STATES[key]), 'wait'], 'wait': 'PASS'}).encode(),
            'semantics.json': json.dumps({**common, 'nodes': [node]}).encode(),
        }
        manifest = {
            **common, 'scenario': key.split('-')[1], 'scenario_version': 1,
            'source_dirty': False,
            'fixture_revision': 'synthetic-v1', 'level': 'widget-fixture',
            'native_runtime': 'NOT_RUN', 'platform': platform, 'viewport': viewport,
            'dpr': dpr, 'text_scale': scale, 'expected': STATES[key], 'observed': STATES[key],
            'verdict': 'PASS', 'digests': {k: hashlib.sha256(raw).hexdigest() for k, raw in parts.items()},
            **{k: source[k] for k in ('run_id', 'run_attempt', 'namespace')},
        }
        parts['manifest.json'] = json.dumps(manifest).encode()
        for suffix, raw in parts.items():
            (directory / (key + '.' + suffix)).write_bytes(raw)


class ScenarioTests(unittest.TestCase):
    def test_partial_diagnostics_still_require_valid_companions_source_and_safe_content(self):
        current = {**identity(), 'component': 'flutter', 'profile': 'dart', 'namespace': 'flutter'}
        key = 'flutter-admin-roles-error'
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            populate(root, current, [key])
            files = {path.name: path for path in root.iterdir()}
            package = root / 'package'
            captures.pack(files, package, current)
            captures.restore(package, root / 'restored', current)
            self.assertEqual(set(files), {p.name for p in (root / 'restored').iterdir()})
            for change in ('missing', 'source', 'dirty', 'state', 'digest', 'privacy', 'actions', 'attempt'):
                with self.subTest(change=change):
                    populate(root, current, [key])
                    subset = dict(files)
                    manifest = subset[key + '.manifest.json']
                    value = json.loads(manifest.read_bytes())
                    if change == 'missing':
                        del subset[key + '.semantics.json']
                    elif change == 'dirty':
                        value['source_dirty'] = True
                    elif change == 'source':
                        value['source_revision'] = 'b' * 40
                    elif change == 'attempt':
                        value['run_attempt'] = '2'
                    elif change == 'state':
                        value['observed'] = 'loading'
                    elif change == 'digest':
                        value['digests']['png'] = 'a' * 64
                    else:
                        part = ('semantics' if change == 'privacy' else 'actions') + '.json'
                        path = subset[key + '.' + part]
                        item = json.loads(path.read_bytes())
                        if change == 'privacy':
                            item['nodes'][0]['label'] = 'private-canary'
                        else:
                            item['actions'][0] = 'private-canary'
                        path.write_bytes(json.dumps(item).encode())
                        value['digests'][part] = hashlib.sha256(path.read_bytes()).hexdigest()
                    manifest.write_bytes(json.dumps(value).encode())
                    with self.assertRaises(ValueError) as error:
                        captures.pack(subset, root / change, current)
                    self.assertNotIn('private-canary', str(error.exception))
                    self.assertFalse((root / change).exists())

    def test_success_cannot_drop_a_whole_checkpoint(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            current = {**identity(), 'component': 'flutter', 'profile': 'dart', 'namespace': 'flutter'}
            populate(root, current)
            files = {path.name: path for path in root.iterdir()}
            self.assertEqual(set(FILES), set(files))
            scenario_evidence.validate(files, current, success=True)
            partial = {name: path for name, path in files.items() if not name.startswith('flutter-admin-roles-error.')}
            with self.assertRaises(ValueError):
                scenario_evidence.validate(partial, current, success=True)
