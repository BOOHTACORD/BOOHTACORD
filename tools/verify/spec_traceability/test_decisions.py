import tempfile
import unittest
from pathlib import Path

from ._fixtures import packet, save, write
from .verify import verify


class DecisionsTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.manifest = packet(self.root)

    def replacement(self, status='superseded'):
        old = self.manifest['decisions'][0]
        new = 'docs/adr/replacement.md'
        old.update(status=status, superseded_by=[new])
        write(self.root, old['path'], f'# Old\nRequirements-Status: {status}\n## Decision\nHistorical only.\n')
        write(self.root, new, '# New\nRequirements-Status: accepted\n## Decision\nReplacement policy.\n')
        self.manifest['decisions'].append({'path': new, 'status': 'accepted',
                                           'supersedes': [old['path']], 'superseded_by': []})
        return new

    def test_replaced_decision_cannot_remain_active(self):
        self.replacement()
        save(self.root, self.manifest)
        with self.assertRaisesRegex(ValueError, 'active.*superseded'):
            verify(self.root)

    def test_explicit_replacement_preserves_history_and_validates(self):
        self.manifest['active_decisions'] = [self.replacement()]
        save(self.root, self.manifest)
        self.assertEqual(verify(self.root)['decision_count'], 2)

    def test_partial_replacement_keeps_remaining_decision_active(self):
        new = self.replacement('partially-superseded')
        self.manifest['active_decisions'].append(new)
        save(self.root, self.manifest)
        self.assertEqual(verify(self.root)['decision_count'], 2)

    def test_unresolved_supersedes_or_inconsistent_status_is_rejected(self):
        new = self.replacement()
        self.manifest['active_decisions'] = [new]
        self.manifest['decisions'][1]['supersedes'] = ['docs/adr/missing.md']
        save(self.root, self.manifest)
        with self.assertRaisesRegex(ValueError, 'replacement'):
            verify(self.root)

    def test_proposal_cannot_approve_current_scope(self):
        self.manifest['decisions'][0]['status'] = 'proposed'
        write(self.root, self.manifest['decisions'][0]['path'], '# Proposal\nRequirements-Status: proposed\n## Decision\n')
        save(self.root, self.manifest)
        with self.assertRaisesRegex(ValueError, 'active.*proposed'):
            verify(self.root)

    def test_machine_status_cannot_silently_override_adr_header(self):
        write(self.root, self.manifest['decisions'][0]['path'], '# Proposal\nRequirements-Status: proposed\n## Decision\n')
        with self.assertRaisesRegex(ValueError, 'status.*header'):
            verify(self.root)

    def test_proposal_cannot_replace_an_accepted_decision(self):
        new = self.replacement()
        self.manifest['active_decisions'] = []
        self.manifest['decisions'][1]['status'] = 'proposed'
        write(self.root, new, '# Proposal\nRequirements-Status: proposed\n## Decision\nNot accepted.\n')
        save(self.root, self.manifest)
        with self.assertRaisesRegex(ValueError, 'replacement.*accepted'):
            verify(self.root)

    def test_accepted_decision_cannot_silently_disappear_from_current_set(self):
        self.manifest['active_decisions'] = []
        save(self.root, self.manifest)
        with self.assertRaisesRegex(ValueError, 'active.*incomplete'):
            verify(self.root)
