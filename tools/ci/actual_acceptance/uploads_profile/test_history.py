"""Uploads profile must join all peer receipts without relaxing retry integrity."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from ..plan import PROFILES
from ..fan_in import verify_downloaded
from ..ws_profile.test_history import make as base_make
from tools.qa.uploads_access.access import PNG


def make(root,profile):
 folder=base_make(root,profile);path=folder/"result.json";row=json.loads(path.read_text())
 owner=hashlib.sha256(profile.encode()).hexdigest()[:16]
 row.update(owner="qa-client-"+owner,port_namespace="disposable-github-hosted-vm/123/1/runtime/"+owner)
 if profile in ("lifecycle","next"):
  digest=hashlib.sha256(PNG).hexdigest();capture=folder/"captures"/(digest+".png")
  capture.parent.mkdir();capture.write_bytes(PNG)
  row["captures"]=[dict(path=".out/synthetic/capture.png",sha256=digest,bytes=len(PNG))]
 path.write_text(json.dumps(row));return folder


class UploadHistoryTests(unittest.TestCase):
 def test_all_five_original_attempt_archives_and_upload_tamper(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp).resolve();folders={p:make(root,p) for p in PROFILES}
   verify_downloaded(root,list(PROFILES),'a'*40,'123','2','success')
   self.assertEqual(len(folders),5)
   upload=folders['uploads-access']
   self.assertEqual(json.loads((upload/'result.json').read_text())['run_attempt'],'1')
   report=upload/'reports/uploads-access/report.json';report.write_bytes(report.read_bytes()+b' ')
   with self.assertRaises(ValueError):verify_downloaded(root,list(PROFILES),'a'*40,'123','2','success')

 def test_missing_upload_and_failed_fan_in_never_pass(self):
  for absent in (True,False):
   with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp).resolve()
    for profile in PROFILES:
     if absent and profile=='uploads-access':continue
     make(root,profile)
    with self.assertRaises(ValueError):
     verify_downloaded(root,list(PROFILES),'a'*40,'123','2','success' if absent else 'failure')
