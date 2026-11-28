from copy import deepcopy
import unittest
from .receipt import CASES,validate_browser

class ReceiptTests(unittest.TestCase):
    def test_each_failure_or_missing_case_rejects_otherwise_green_receipt(self):
        valid={'status':'PASS','width':1440,'cases':dict.fromkeys(CASES,True)}
        self.assertEqual(validate_browser(valid),valid)
        for case in CASES:
            for change in ('missing','false','string'):
                value=deepcopy(valid)
                if change=='missing':del value['cases'][case]
                else:value['cases'][case]=False if change=='false' else 'true'
                with self.subTest(case=case,change=change),self.assertRaises(ValueError):validate_browser(value)

    def test_failed_stage_or_unknown_private_fields_cannot_enter_public_receipt(self):
        valid={'status':'PASS','width':393,'cases':dict.fromkeys(CASES,True)}
        for value in ({**valid,'status':'FAIL'},{**valid,'cookie':'private'},
                      {**valid,'cases':{**valid['cases'],'body':'private'}},{**valid,'width':0}):
            with self.assertRaises(ValueError):validate_browser(value)
