import tempfile
import unittest
from unittest.mock import patch

from support_gateway.publisher import Publisher
from support_gateway.store import Store


class FairnessTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = directory.name
        self.lookups = []
        self.created = []
        self.comments = []
        self.found = {}
        self.restart()

    def restart(self):
        self.store = Store(self.root)
        self.addCleanup(self.store.db.close)
        self.publisher = Publisher(self.store, self.broker)

    def submit(self, n, conversation=None):
        conversation = n if conversation is None else conversation
        return self.store.submit(str(conversation // 20), dict(
            operation_id=f'{n:032x}', conversation=f'{conversation:032x}',
            body=str(n), files=[], consent_version=1))

    def broker(self, op, **args):
        if op == 'repository':
            return dict(private=False)
        if op == 'find_operation':
            self.lookups.append(args['marker'])
            return self.found.get(args['marker'])
        if op == 'create_issue':
            self.created.append(args['body'].splitlines()[0])
            return dict(issue=100 + len(self.created))
        if op == 'issue':
            return dict(exists=True)
        if op == 'create_comment':
            self.comments.append(args['issue'])
            return dict(issue=args['issue'], id=1001)
        raise AssertionError(op)

    def test_full_uncertain_batch_cannot_starve_new_ticket(self):
        for n in range(20):
            self.store.publishing(self.submit(n))
        self.submit(20)
        for _ in range(4):
            self.publisher.publish()
        self.assertEqual(self.created, ['20'])
        self.assertEqual(len(self.lookups), len(set(self.lookups)))

    def test_multiple_batches_reconcile_during_new_traffic_without_overtaking(self):
        for n in range(60):
            self.store.publishing(self.submit(n))
        self.submit(1000, conversation=0)
        first = self.store.pending()[0]['marker']
        with patch('time.time', return_value=2000000000):
            for n in range(60, 67):
                self.submit(n)
                self.publisher.publish()
                if n == 60:
                    self.store.db.close()
                    self.restart()
        self.assertEqual(self.created, list(map(str, range(60, 67))))
        self.assertEqual(len(self.lookups), 60)
        self.assertEqual(len(set(self.lookups)), 60)
        self.assertFalse(self.comments)
        self.found[first] = dict(issue=42)
        with patch('time.time', return_value=2000000061):
            for _ in range(3):
                self.publisher.publish()
        self.assertEqual(self.comments, [42])
        self.assertEqual(len(self.created), 7)

    def test_removed_issue_cannot_revive_obsolete_consent_or_block_new_consent(self):
        self.store.visibility(True)
        self.store.publishing(self.submit(1), 17)
        self.store.visibility(False)
        self.store.submit('0', dict(operation_id=f'{2:032x}', conversation=f'{1:032x}',
                                    body='2', files=[], consent_version=2))
        self.publisher.broker = lambda op, **args: (
            dict(exists=False) if op == 'issue' else self.broker(op, **args))
        for _ in range(3):
            self.publisher.publish()
        self.assertEqual(self.created, ['2'])
        self.assertFalse(self.store.pending())
