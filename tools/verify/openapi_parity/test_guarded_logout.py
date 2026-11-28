"""Legacy logout stays optional while owned-resource account fences stay required."""
import copy
import json
import unittest
from .source import ROOT, routes
from .validate import validate


class GuardedLogoutContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.native=routes()
        cls.contract=json.loads((ROOT/'contracts/openapi.yaml').read_text(encoding='utf-8-sig'))

    def test_legacy_compatible_logout_guard_is_optional(self):
        self.assertGreater(validate(self.contract,self.native),0)

    def test_contract_cannot_make_logout_guard_mandatory(self):
        document=copy.deepcopy(self.contract)
        for parameter in document['paths']['/api/v1/auth/logout']['post']['parameters']:
            if parameter['name']=='X-Account-ID':parameter['required']=True
        with self.assertRaisesRegex(ValueError,'required parameter'):
            validate(document,self.native)

    def test_other_account_fences_cannot_become_optional(self):
        checked=0
        for path,item in self.contract['paths'].items():
            if path=='/api/v1/auth/logout':continue
            for method,operation in item.items():
                for index,parameter in enumerate(operation.get('parameters',[])):
                    if parameter.get('name')!='X-Account-ID':continue
                    checked+=1
                    document=copy.deepcopy(self.contract)
                    document['paths'][path][method]['parameters'][index]['required']=False
                    with self.subTest(path=path,method=method),self.assertRaisesRegex(ValueError,'required parameter'):
                        validate(document,self.native)
        self.assertGreater(checked,0,'No mandatory resource account fence was exercised')
