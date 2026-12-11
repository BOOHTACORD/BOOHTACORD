"""Verify isolated two-client voice and screen flows via Grafana and Tempo."""
import json
import os
import re
import subprocess
from pathlib import Path

from tools.qa.client_lifecycle.stack import ready
from ..authenticated_kick import ORIGIN, run_stack
from ..kick_readback import GRAFANA
from .screen_graph import verify


def exercise(stack):
    ready(GRAFANA + '/api/health')
    proc = subprocess.run(['node', str(Path(__file__).with_suffix('.mjs'))],
                          env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
                          input=json.dumps(dict(password=stack.password)),
                          capture_output=True, encoding='utf-8', timeout=240)
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,50}', stage) else 'browser failed')
    receipt = json.loads(proc.stdout)
    if type(receipt['frames']) is not int or receipt['frames'] < 2 or receipt['colors'] != 2:
        raise RuntimeError('missing changing video')
    print(f"Chromium: two connected peers, {receipt['frames']} viewer frames, two colors, share stopped", flush=True)
    if os.environ.get('QA_VOICE_RECONNECT') == '1':
        frames = receipt.get('recovered', {}).get('frames')
        if type(frames) is not int or frames < 2:
            raise RuntimeError('missing recovered video')
        print(f'Chromium: receiver reconnected, {frames} new frames', flush=True)
    if os.environ.get('QA_FIRST_FRAME_RETRY') == '1':
        retry = receipt.get('firstFrameRetry', {})
        if retry.get('framesAtRelease') != 0 or retry.get('withheld', 0) < 1:
            raise RuntimeError('missing-first-frame-fault')
        print(f"Chromium: first frame withheld for {retry['releasedAfterMs']} ms, then decoded video", flush=True)
    verify(receipt, stack.password)
    if 'firstFrameRetry' in receipt:
        print('Grafana: first-frame timeout and success share one flow and two attempts', flush=True)
    if 'recovered' in receipt:
        print('Grafana: voice reconnect verified on original viewer lease', flush=True)
    print('Grafana: both joins, publication, first frame and stop verified', flush=True)


if __name__ == '__main__':
    run_stack(exercise)
