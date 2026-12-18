"""Fixed backend worker/stage/event names and the normalized HTTP template."""
import re

from .scenarios import scenario

ATTRIBUTE_CALL = r'attribute\.(?:String|Int|Float64|Bool)\(\s*"([^"]+)"'
FLOW_STAGE_HELPER = 'backend/internal/observability/flow_stage/span.go'
REQUEST_STAGE_HELPER = 'backend/internal/observability/flow_stage/request.go'


def matches_consumer(name, kind, text):
    # http.route is a scoped TraceQL attribute, not a literal span name.
    if kind == 'span/event' and name != 'http.route':
        return re.search(r'(?<![\w.-])' + re.escape(name) + r'(?![\w.-])', text)
    return re.search(re.escape(name) + r'(?:_(?:bucket|sum|count))?(?![a-zA-Z0-9_])', text)


def flow_stage_shared_keys(root, helpers=('Begin', 'End'), source_path=FLOW_STAGE_HELPER):
    """Literal SetAttributes keys declared by the selected flow_stage helpers."""
    path = root / source_path
    if not path.exists():
        return []
    source = path.read_text(encoding='utf-8')
    keys = set()
    for name in helpers:
        match = re.search(r'func %s\(.*?\n\}' % name, source, re.S)
        if match:
            calls = re.findall(r'^[ \t]*(?:span|trace\.SpanFromContext\(ctx\))\.SetAttributes\((.*?)\)[ \t]*$', match.group(0), re.M | re.S)
            for call in calls:
                keys.update(re.findall(ATTRIBUTE_CALL, call))
    return sorted(keys)


def inventory(root, producer, consumers, delivery):
    result = []
    shared_keys = flow_stage_shared_keys(root)
    storage_keys = flow_stage_shared_keys(root, ('Storage',))
    request_keys = flow_stage_shared_keys(root, ('BeginRequest',), REQUEST_STAGE_HELPER)
    for path in sorted((root / 'backend/internal').rglob('*.go')):
        if path.name.endswith('_test.go'):
            continue
        source = path.read_text(encoding='utf-8')
        found = [(m.group(1), m.start(), 'span') for m in re.finditer(r'(?:\.Start|\.start|flowstage\.Begin(?:Request)?)\([^,\n]+,\s*"([^"]+)"', source)]
        found += [(m.group(1), m.start(), 'event') for m in re.finditer(r'\.AddEvent\(\s*"([^"]+)"', source)]
        if path.as_posix().endswith('/guild_lifecycle/finish.go'):
            found += [(m.group(1), m.start(), 'event') for m in re.finditer(r'"(app\.registration\.welcome\.[^"]+)"', source)]
        for name, pos, kind in found:
            attrs = sorted(set(re.findall(ATTRIBUTE_CALL, source)))
            scope = 'Literal attribute keys in producer; flow/session metadata may additionally come from shared binding helpers. No metric labels.'
            if source.startswith('flowstage.Begin', pos):
                if shared_keys:
                    attrs = sorted(set(attrs) | set(shared_keys))
                    scope = ('Literal attribute keys in producer; ' + ', '.join(shared_keys) +
                             ' declared by the shared flow_stage Begin and End SetAttributes helpers; '
                             'flow/session metadata may additionally come from shared binding helpers. No metric labels.')
                if source.startswith('flowstage.BeginRequest', pos) and request_keys:
                    attrs = sorted(set(attrs) | set(request_keys))
                    scope += ' Optional client claims from the validated diagnostic session binding.'
                if name == 'message.store' and 'flowstage.Storage(' in source and storage_keys:
                    attrs = sorted(set(attrs) | set(storage_keys))
                    scope += ' Conditional storage result from the flow_stage Storage helper.'
            relative_path = path.relative_to(root).as_posix()
            result.append({'scenario': scenario(name, relative_path), 'producer': [producer(path, source.count('\n', 0, pos) + 1)],
                'source_name': name, 'exported_name': name, 'type': 'span/event', 'unit': 'duration/timestamp ns',
                'record_kind': kind, 'attributes_or_labels': attrs, 'attribute_scope': scope,
                'frequency': 'per actual stage/attempt/state transition; no event per frame or regular heartbeat',
                'storage': 'private Tempo', 'consumers': consumers(name, 'span/event'),
                'decision': 'add' if name.startswith(('app.screen.viewer.', 'app.screen.audience.')) else 'keep',
                'reason': 'Keep actual transition/worker outcome and causal links separate from polling and HTTP acknowledgement.',
                'delivery': {**delivery('OTLP-trace'), 'boundary': 'Server OTel -> bounded exporter -> Collector -> private Tempo'}})
            if name == 'app.channel.read_cursor.unavailable':
                result[-1]['frequency'] = 'once for a domain-unavailable cursor; other 404 causes do not emit this event'
                result[-1]['reason'] = 'Bounded result does not reveal whether channel or message was inaccessible.'
    path = root / 'backend/internal/observability/trace_http/middleware.go'
    binder = root / 'backend/internal/observability/bind_flow/request.go'
    owners = [producer(binder), producer(path)] if binder.exists() else [producer(path)]
    result.append({'scenario': 'telemetry', 'producer': owners,
        'source_name': 'HTTP normalized request', 'exported_name': '${SAFE_METHOD} ${SERVEMUX_ROUTE_TEMPLATE}',
        'name_kind': 'registered normalized template; unmatched collapsed', 'type': 'span/event',
        'unit': 'duration ns', 'attributes_or_labels': ['http.request.method', 'http.route', 'http.response.status_code', 'request_id', 'user.id', 'session.id', 'client.platform', 'app.client.version'],
        'attribute_scope': 'Identity follows server authentication; optional bounded client claims require the current diagnostic session binding.',
        'frequency': 'sampled request completion, except explicitly operational paths; presence success suppression is outcome-aware',
        'storage': 'private Tempo', 'consumers': consumers('http.route', 'span/event'), 'decision': 'change',
        'reason': 'Successful routine presence spans suppressed independently of complete HTTP metrics; errors, meaningful transitions and flow-bound calls retained.',
        'delivery': {**delivery('OTLP-trace'), 'boundary': 'Server OTel -> bounded exporter -> Collector -> private Tempo'}})
    return result
