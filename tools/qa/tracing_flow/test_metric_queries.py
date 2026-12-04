"""The PromQL verifier must inspect nested Grafana rows."""
import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from . import check_metric_queries


class MetricQueryTraversalTest(unittest.TestCase):
    def test_queries_inside_collapsed_rows_are_checked(self):
        document = {'panels': [{'id': 1, 'panels': [{'id': 66, 'targets': [{'expr': 'up'}]}]}]}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'dashboard.json'
            path.write_text(json.dumps(document), encoding='utf8')
            response = io.BytesIO(b'{"status":"success","data":{"result":[]}}')
            output = io.StringIO()
            with patch('sys.argv', ['check_metric_queries.py', 'http://127.0.0.1:19091', str(path)]), \
                 patch('urllib.request.build_opener') as opener, contextlib.redirect_stdout(output):
                opener.return_value.open.return_value = response
                check_metric_queries.main()
            self.assertIn('panel=66 status=success series=0', output.getvalue())
            opener.return_value.open.assert_called_once()


if __name__ == '__main__':
    unittest.main()
