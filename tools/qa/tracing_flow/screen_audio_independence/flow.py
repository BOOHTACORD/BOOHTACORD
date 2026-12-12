"""Run the owned Chromium/LiveKit screen-audio deafen acceptance."""
import json
import os
import re
import subprocess
from pathlib import Path

from ..authenticated_kick import ORIGIN, run_stack


def exercise(stack):
    proc = subprocess.run(
        ['node', str(Path(__file__).with_name('browser.mjs'))],
        env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
        input=json.dumps({'password': stack.password}),
        capture_output=True, encoding='utf-8', timeout=200,
    )
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,60}', stage) else 'browser-failure')
    receipt = json.loads(proc.stdout)
    print(json.dumps(receipt, sort_keys=True), flush=True)


if __name__ == '__main__':
    run_stack(exercise)
