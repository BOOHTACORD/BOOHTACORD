import hashlib
import json
import time
import unittest
from unittest.mock import patch

from support_gateway import attachments, server
from support_gateway.store import Store

class RepairTests(unittest.TestCase):
    def setUp(self):
        import tempfile
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = tmp.name
        self.store = Store(self.root)
        self.addCleanup(self.store.db.close)
        self.data = b'synthetic'
        self.blob = self.store.blob('tenant', 'a'*32, 0)
        self.blob.write_bytes(self.data)
        item = dict(name='file.txt', size=len(self.data), sha256=hashlib.sha256(self.data).hexdigest())
        self.store.submit('tenant', dict(operation_id='a'*32, conversation='a'*32,
                          body='synthetic', consent_version=1, files=[item]))

    def unavailable(self):
        def broker(op, **kwargs):
            if op == 'repository':
                return dict(private=False)
            self.fail('damaged file reached broker')
        with self.assertRaises(FileNotFoundError):
            server.Publisher(self.store, broker).publish()
        return self.store

    def test_same_size_corruption_requests_repair(self):
        self.blob.write_bytes(b'X'*len(self.data))
        store = self.unavailable()
        repair = attachments.repair_request(store, 'tenant')
        self.assertEqual(repair['sha256'], hashlib.sha256(self.data).hexdigest())

    def test_large_replies_fit_one_megabyte_without_dropping_the_tail(self):
        self.store.published(1, 21)
        for i in range(100):
            self.store.reply(21, 100+i, '🙂'*7800)
        ids = []
        while len(ids)<100:
            rows = self.store.replies('tenant', ids[-1] if ids else 0)
            self.assertTrue(rows)
            self.assertLess(len(json.dumps(dict(replies=rows))), 999000)
            ids.extend(r['id'] for r in rows)
        self.assertEqual(ids, list(range(1,101)))

    def test_only_own_missing_file_can_be_requested_once_per_minute_across_restart(self):
        from support_gateway.attachments import repair_request
        self.blob.unlink()
        store = self.unavailable()
        self.assertIsNone(repair_request(store, 'other'))
        expected = dict(operation_id='a'*32, conversation='a'*32, index=0,
                        sha256=hashlib.sha256(self.data).hexdigest())
        self.assertEqual(repair_request(store, 'tenant'), expected)
        store.db.close()
        store = Store(self.root)
        self.addCleanup(store.db.close)
        self.assertIsNone(repair_request(store, 'tenant'))
        with patch.object(time, 'time', return_value=time.time() + 61):
            self.assertEqual(repair_request(store, 'tenant'), expected)
        store.visibility(True)
        store.visibility(False)
        with patch.object(time, 'time', return_value=time.time() + 121):
            self.assertIsNone(repair_request(store, 'tenant'))
