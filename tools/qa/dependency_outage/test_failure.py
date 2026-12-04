import copy
from pathlib import Path
import unittest
from .failure import diagnostic, location


class FailureDiagnosticTest(unittest.TestCase):
    def test_typed_signal_failure_retains_only_finite_location(self):
        value=self.fixture();value.update(failure_type='PeerOperationFailure',
            failure_frame=dict(file='media_connect.py',line=22))
        result=diagnostic(value,'a'*40)
        self.assertEqual(result['failure_type'],'PeerOperationFailure')
        self.assertEqual(result['failure_frame'],dict(file='media_connect.py',line=22))
        self.assertNotIn('never publish',str(result))

    def fixture(self):
        return dict(status='FAIL', source_revision='a'*40, stage='media',
                    failure_type='ValueError', failure_frame=dict(file='media.py', line=35),
                    cases=[dict(case='database-concurrent', password='never publish')],
                    secret='never publish', error='never publish')

    def test_retains_only_finite_source_bound_failure_fields(self):
        value=self.fixture(); before=copy.deepcopy(value)
        result=diagnostic(value, 'a'*40)
        self.assertEqual(result, dict(status='FAIL', source_revision='a'*40, stage='media',
            failure_type='ValueError', failure_frame=dict(file='media.py', line=35),
            completed_cases=1, last_case='database-concurrent'))
        self.assertNotIn('never publish', str(result))
        self.assertEqual(value, before)

    def test_rejects_wrong_source_unknown_fields_and_invalid_case_order(self):
        for key,value in [('source_revision','b'*40),('stage','private-data'),
                ('stage',[]),('failure_type',None),
                ('failure_type','private-data'),('failure_frame',dict(file='/secret',line=2)),
                ('cases',[dict(case='private-data')])]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                report=self.fixture(); report[key]=value; diagnostic(report,'a'*40)

    def test_location_excludes_exception_message_and_host_paths(self):
        root=Path('/test-root')
        namespace={}
        code=compile("raise ValueError('private-message')",str(root/'tools/qa/dependency_outage/media.py'),'exec')
        try: exec(code,namespace)
        except ValueError as error: result=location(error,root)
        self.assertEqual(result,dict(file='media.py',line=1))
        self.assertNotIn('private',str(result))
