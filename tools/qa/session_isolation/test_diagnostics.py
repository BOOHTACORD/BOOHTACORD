import json
import unittest
from .diagnostics import state

class DiagnosticSafetyTests(unittest.TestCase):
    def test_namespace_and_label_are_checked_before_container_state(self):
        commands=[]
        def command(args,**_):commands.append(args);return 'foreign'
        with self.assertRaises(ValueError):state('production','api',command)
        self.assertEqual(commands,[])
        with self.assertRaises(ValueError):state('qa-client-'+'a'*16,'api',command)
        self.assertEqual(len(commands),1)

    def test_only_fixed_operational_fields_escape_inspection(self):
        owner='qa-client-'+'a'*16
        def command(args,**_):return owner if 'Labels' in args[-1] else json.dumps({'Status':'running','OOMKilled':False,'ExitCode':0,'Error':'private path','Pid':123})
        self.assertEqual(state(owner,'api',command),{'status':'running','oom_killed':False,'exit_code':0})
