import hashlib
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from support_gateway import server
from support_gateway.store import Store


class OutageTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        store = Store(self.root)
        self.blob = store.blob('tenant', 'a'*32, 0)
        self.data = b'synthetic'
        self.blob.write_bytes(self.data)
        item = dict(name='file.txt', size=len(self.data), sha256=hashlib.sha256(self.data).hexdigest())
        for key in ('a', 'b', 'c'):
            store.submit('tenant', dict(operation_id=key*32, conversation=('a' if key == 'c' else key)*32,
                         body='synthetic ' + key, consent_version=1, files=[item] if key == 'a' else []))
        store.db.close()
        self.creates = []
        self.uploads = self.polls = 0
        self.offline = False

    def broker(self, socket, op, **args):
        if self.offline:
            raise OSError
        if op == 'repository':
            return dict(private=False)
        if op == 'asset_release': return dict(id=1)
        if op == 'upload_asset':
            self.uploads += 1
            (self.root / args['blob']).read_bytes()
            return dict(url='https://example.invalid/synthetic')
        if op == 'create_issue':
            self.creates.append(args['body'].splitlines()[0])
            return dict(issue=2 if self.creates[-1].endswith('b') else 1)
        if op == 'comments':
            self.polls += 1
            return [dict(id=10, issue=2, login='staff', body='synthetic')]
        if op == 'permission': return dict(permission='write')
        if op == 'issue': return dict(exists=True)
        if op == 'create_comment':
            return dict(issue=1, id=11)
        raise AssertionError(op)

    def restart(self, cycles):
        store = Store(self.root)
        self.addCleanup(store.db.close)
        with patch.object(server, 'Store', return_value=store), patch.object(server, 'call', self.broker), \
             patch.object(server.threading, 'Thread') as thread, patch.object(server, 'ThreadingHTTPServer'), \
             patch.object(server.time, 'sleep', side_effect=[None]*(cycles-1)+[SystemExit]):
            server.run(self.root, None, '127.0.0.1:0')
            with self.assertRaises(SystemExit):
                thread.call_args.kwargs['target']()
        return store

    def test_expiry_with_outage_and_restart(self):
        orphan = self.root / ('f'*32)
        orphan.write_bytes(self.data)
        old = time.time() - 86401
        for path in (orphan, self.blob):
            os.utime(path, (old, old))
        self.offline = True
        self.restart(1).db.close()
        self.assertFalse(orphan.exists())
        self.assertTrue(self.blob.exists())
        self.offline = False
        store = self.restart(3)
        self.assertEqual(self.creates, ['synthetic a', 'synthetic b'])
        self.assertEqual(self.uploads, 1)
        self.assertEqual(len(store.replies('tenant', 0)), 1)
        self.assertFalse(self.blob.exists())
        self.assertFalse(store.pending())

    def test_missing_file_does_not_block_replies_or_another_chat(self):
        self.blob.unlink()
        store = self.restart(3)
        self.assertEqual(self.creates, ['synthetic b'])
        self.assertEqual(self.polls, 3)
        self.assertEqual(len(store.replies('tenant', 0)), 1)
        self.assertLessEqual(self.uploads, 1)
        self.assertEqual(store.pending()[0]['operation'], 'a'*32)

        job = store.pending()[0]
        self.assertEqual(job['reason'], 'attachment_unavailable')
        self.assertFalse(store.pending(ready=True))
        with self.assertRaises(ValueError):
            server.stage(store, 'tenant', 'a'*32, 0, self.data, '0'*64)
        server.stage(store, 'tenant', 'a'*32, 0, self.data, hashlib.sha256(self.data).hexdigest())
        store.db.close()
        with patch.object(time, 'time', return_value=job['due'] + 1):
            self.assertFalse(self.restart(2).pending())
        self.assertEqual(self.creates, ['synthetic b', 'synthetic a'])
        self.assertEqual(self.uploads, 1)
