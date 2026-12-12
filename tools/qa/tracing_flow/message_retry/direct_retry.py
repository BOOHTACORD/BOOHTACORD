"""Exercise real direct-message confirmation loss and read the private receipt."""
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

ROWS = """SELECT json_build_object(
 'actor',m.author_id,'id',m.id,'client',m.client_message_id,'conversation',d.id,
 'receiver',CASE WHEN d.participant_one_id=m.author_id THEN d.participant_two_id
                 WHEN d.participant_two_id=m.author_id THEN d.participant_one_id END,
 'digest',encode(sha256(convert_to(m.body,'UTF8')), 'hex'))
 FROM direct_message_messages m JOIN direct_messages d ON d.id=m.direct_message_id"""


def check_rows(rows, receipt, marker):
    first = receipt['first']
    expected = dict(actor=receipt['actor'], receiver=receipt['target'], conversation=receipt['directID'],
                    id=first['messageId'], client=first['clientId'], digest=hashlib.sha256(marker.encode()).hexdigest())
    if rows != [expected]:
        raise RuntimeError('direct-message-receipt-mismatch')


def exercise(stack):
    ready(GRAFANA + '/api/health')
    marker = secrets.token_hex(18)
    child = subprocess.run(
        ['node', str(Path(__file__).with_suffix('.mjs'))],
        input=json.dumps(dict(password=stack.password, marker=marker)),
        env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
        capture_output=True, encoding='utf-8', timeout=200,
    )
    if child.returncode:
        stage = child.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,40}', stage) else 'browser-failure')
    try:
        receipt = json.loads(child.stdout)
    except ValueError:
        raise RuntimeError('invalid-browser-receipt') from None
    check_rows([json.loads(line) for line in sql(stack, ROWS).splitlines()], receipt, marker)
    print('Chromium and PostgreSQL: one POST, two receipts, one DM row, one render per participant', flush=True)
    verify(receipt, stack.password, marker, direct=True)
    print('Grafana: failed DM confirmation, linked retry and verified receiver render cause', flush=True)


if __name__ == '__main__':
    run_stack(exercise)
