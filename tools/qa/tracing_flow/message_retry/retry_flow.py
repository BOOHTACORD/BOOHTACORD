"""Run message receipt recovery on the disposable tracing stack."""
import hashlib
import json
import os
import re
import secrets
import subprocess
from pathlib import Path

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_readback import GRAFANA, sql
from .retry_graph import verify

ROWS = """SELECT json_build_object('actor',author_id,'id',id,'client',client_message_id,
 'digest',encode(sha256(convert_to(body,'UTF8')), 'hex')) FROM messages WHERE kind='USER'"""


def exercise(stack):
    ready(GRAFANA + '/api/health')
    marker = secrets.token_hex(18)
    proc = subprocess.run(['node', str(Path(__file__).with_suffix('.mjs'))],
                          env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
                          input=json.dumps(dict(password=stack.password, marker=marker)),
                          capture_output=True, encoding='utf-8', timeout=200)
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser-failure')
    receipt = json.loads(proc.stdout)
    rows = [json.loads(line) for line in sql(stack, ROWS).splitlines()]
    first = receipt['first']
    if rows != [dict(actor=receipt['actor'], id=first['messageId'], client=first['clientId'],
                     digest=hashlib.sha256(marker.encode()).hexdigest())]:
        raise RuntimeError('message-receipt-mismatch')
    print('Chromium and PostgreSQL: one POST, two receipt checks, one committed message, one render per client', flush=True)
    verify(receipt, stack.password, marker)
    print('Grafana: failed sender confirmation, linked successful retry, verified receiver render cause', flush=True)


if __name__ == '__main__':
    run_stack(exercise)
