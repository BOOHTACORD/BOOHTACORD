"""Confirm AFK arrival through the real browser and the owned voice stack."""
import json
import os
import re
import subprocess
import time
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlencode

from tools.qa.client_lifecycle.stack import ready
from tools.qa.trace_queries.check_trace_queries import panels, render_query
from ..authenticated_kick import ORIGIN, ROOT, run_stack
from ..kick_graph import _attrs, _hex, _spans
from ..kick_readback import GRAFANA, get, read_trace, sql
from ..read_cursor_race.database import checked_uuid
from ..screen_media.screen_checks import JOIN, terminal

TRACEPARENT = re.compile(r'00-([a-f0-9]{32})-([a-f0-9]{16})-01')
LEASE_ROUTE = 'POST /api/v1/voice/channels/{channelID}/leases'


def check_database(stack, actor, member, source, destination):
    query = f"""SELECT json_build_array(
      (SELECT count(*) FROM voice_leases
       WHERE user_id = '{member}'::uuid AND revoked_at IS NULL),
      (SELECT count(*) FROM voice_leases
       WHERE user_id = '{member}'::uuid AND channel_id = '{destination}'::uuid AND revoked_at IS NULL),
      (SELECT count(*) FROM voice_leases
       WHERE user_id = '{actor}'::uuid AND channel_id = '{source}'::uuid AND revoked_at IS NULL),
      (SELECT count(*) FROM voice_leases v JOIN voice_sfu_revocations r ON r.lease_id = v.id
       WHERE v.user_id = '{member}'::uuid AND v.channel_id = '{source}'::uuid
         AND v.revoked_at IS NOT NULL AND v.revocation_reason = 'AFK_MOVE'
         AND r.channel_id = '{source}'::uuid AND r.target_channel_id = '{destination}'::uuid
         AND r.attempt_count > 0 AND r.completed_at <= r.notification_emitted_at))"""
    if json.loads(sql(stack, query)) != [1, 1, 1, 1]:
        raise RuntimeError('afk-database-witness-mismatch')



def history_contains_arrival(trace_id, member):
    dashboard = json.loads((ROOT / 'docker/observability/dashboards/traces.json').read_text(encoding='utf-8'))
    panel = next(panel for panel in panels(dashboard['panels']) if panel['id'] == 41)
    values = dict.fromkeys(('session', 'visit', 'flow', 'media', 'client_version', 'platform'), '$__all')
    values.update(user=member, producer='boohtacord-web', operation=JOIN, outcome='success')
    query = render_query(panel['targets'][0]['query'], values)
    now = int(time.time())
    result = get('search?' + urlencode({'q': query, 'start': now - 900, 'end': now + 1, 'limit': 100, 'spss': 20}))
    for trace in result.get('traces', []):
        if trace['traceID'].lower().zfill(32) != trace_id:
            continue
        for span_set in trace.get('spanSets') or [trace.get('spanSet', {})]:
            for span in span_set.get('spans', []):
                attributes = {a['key']: a['value'].get('stringValue') for a in span.get('attributes', [])}
                if attributes.get('app.voice.join.trigger') == 'afk_move' and attributes.get('app.flow.outcome') == 'success':
                    return True
    return False


def check_trace(traceparent, member, password):
    match = TRACEPARENT.fullmatch(traceparent)
    if not match or any(not int(part, 16) for part in match.groups()):
        raise RuntimeError('invalid-afk-join-traceparent')
    trace_id, request_id = match.groups()
    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        try:
            doc = read_trace(trace_id, password)
            root = terminal(doc, JOIN, member)
            if _attrs(root).get('app.voice.join.trigger') != 'afk_move':
                raise RuntimeError('afk-destination-trigger-unavailable')
            spans = list(_spans(doc))
            requests = [s for s in spans if s['name'] == 'api.request'
                        and s['service'] == 'boohtacord-web' and _hex(s['spanId']) == request_id
                        and s.get('parentSpanId') == root['spanId']]
            if len(requests) == 1 and sum(
                s['name'] == LEASE_ROUTE and s['service'] == 'boohtacord-api'
                and s.get('parentSpanId') == requests[0]['spanId']
                and _attrs(s).get('http.response.status_code') == 201 for s in spans
            ) == 1 and history_contains_arrival(trace_id, member):
                return
        except (URLError, ValueError):
            pass
        time.sleep(2)
    raise RuntimeError('afk-destination-trace-unavailable')


def exercise(stack):
    ready(GRAFANA + '/api/health')
    proc = subprocess.run(
        ['node', str(Path(__file__).with_name('browser.mjs'))],
        env=dict(os.environ, QA_ORIGIN=ORIGIN, QA_PRIVATE_PIPE='1'),
        input=json.dumps({'password': stack.password}),
        capture_output=True, encoding='utf-8', timeout=260,
    )
    if proc.returncode:
        stage = proc.stderr.strip()
        raise RuntimeError(stage if re.fullmatch('[a-z-]{1,100}', stage) else 'browser-failure')
    witness = json.loads(proc.stdout)
    actor, member, source, destination = (
        checked_uuid(witness[key]) for key in ('actor', 'target', 'source', 'destination')
    )
    if actor == member or source == destination:
        raise RuntimeError('invalid-afk-witness')
    print('Chromium: idle member arrived in the AFK room on a new connected peer', flush=True)
    check_database(stack, actor, member, source, destination)
    print('PostgreSQL: source lease revoked, SFU cleanup before notification, destination active', flush=True)
    check_trace(witness['traceparent'], member, stack.password)
    print('Grafana: destination lease request, successful AFK join and history panel 41 share the exact trace', flush=True)


if __name__ == '__main__':
    run_stack(exercise, web_env={'VITE_TRACE_SAMPLE_RATIO': '1', 'VITE_TELEMETRY_ENABLED': 'true'})
