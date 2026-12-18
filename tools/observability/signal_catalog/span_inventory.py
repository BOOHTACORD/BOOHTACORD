"""Inventory client operations and mapped HTTP events from their native sources."""
import json
import re

from .scenarios import scenario
from .audio_variants import separate_audio_samples

# Full authority: backend/internal/observability/ingest_client_traces/audio_input.go.
AUDIO_INPUT_RELAY_CONTRACT = {
    'attributes_or_labels': ['platform', 'phase', 'result'],
    'attribute_contract': 'backend/internal/observability/ingest_client_traces/audio_input.go',
    'attribute_scope': 'Bounded relay contract: the relay always supplies platform from the validated '
                       'client-platform header and ignores a client-asserted value; phase is stored only '
                       'for the closed vocabulary prejoin, active or reconnect and result only for the '
                       'closed vocabulary success, fallback or error, otherwise the relay keeps platform '
                       'alone; every stored value is a string; device IDs, device labels, audio levels '
                       'and raw audio are never exported.',
}

DESKTOP_UPDATE_RELAY_CONTRACT = {
    'attributes_or_labels': ['platform', 'phase', 'reason', 'version',
                             'app.client.version', 'duration_ms'],
    'attribute_contract': 'backend/internal/observability/ingest_client_traces/desktop_update/attributes.go',
    'attribute_scope': 'Legacy global phase observations. Platform is supplied by the relay; '
                       'phase and reason are bounded enums, version is the optional target package, '
                       'app.client.version is the optional bounded running client claim, and '
                       'duration_ms is elapsed time since the preceding coordinator transition. '
                       'User/session and arbitrary attributes are stripped.',
}

# Full authority: backend/internal/observability/ingest_client_traces/voice_disconnect/attributes.go.
VOICE_DISCONNECT_RELAY_CONTRACT = {
    'attributes_or_labels': ['client.platform', 'voice.disconnect.reason',
                             'voice.disconnect.source', 'voice.reconnect_allowed'],
    'attribute_contract': 'backend/internal/observability/ingest_client_traces/voice_disconnect/attributes.go',
    'attribute_scope': 'Bounded relay contract: the relay always supplies client.platform and ignores a '
                       'client-asserted value; voice.disconnect.reason, voice.disconnect.source and '
                       'voice.reconnect_allowed are emitted only for a valid reason/source pair, otherwise '
                       'the relay keeps platform alone; the server derives the typed reconnect boolean from '
                       'the reason enum.',
}

# Full authority: backend/internal/observability/ingest_client_traces/volume_preference/attributes.go.
VOLUME_PREFERENCE_RELAY_CONTRACT = {
    'attributes_or_labels': ['client.platform', 'volume_preference_apply'],
    'attribute_contract': 'backend/internal/observability/ingest_client_traces/volume_preference/attributes.go',
    'attribute_scope': 'Bounded relay contract: the relay always supplies client.platform and ignores a '
                       'client-asserted value; volume_preference_apply is emitted only for the closed '
                       'outcome vocabulary success, fallback or error, otherwise the relay keeps platform '
                       'alone; account, participant, room, volume percentage and device fields are never '
                       'exported.',
    'frequency': 'bounded per-outcome sample window; at most one span per outcome per five seconds per '
                 'client; not a user action',
}


def span_inventory(root, producer, consumers, delivery):
    contract_path = root / 'contracts/telemetry-flow-v1.json'
    contract = json.loads(contract_path.read_text(encoding='utf-8'))
    sources = []
    for base, ext in (('clients/web/src', '*.ts'), ('clients/flutter/lib', '*.dart')):
        sources.extend(p for p in (root / base).rglob(ext)
                       if '.spec.' not in p.name and p.name not in ('generated.dart', 'generated.ts')
                       and p.relative_to(root).as_posix() != 'clients/web/src/telemetry/flow_contract/fixtures.ts')
    result = []
    for name in contract['operations']:
        owners = [p for p in sorted(sources, key=lambda value: value.as_posix()) if re.search(r"['\"]" + re.escape(name) + r"['\"]", p.read_text(encoding='utf-8'))]
        if not owners:
            # Allowlisting is not evidence that an operation is emitted.
            continue
        signal = {'scenario': scenario(name), 'producer': [producer(p) for p in owners],
            'source_name': name, 'exported_name': name, 'type': 'span/event', 'unit': 'span duration in ns; attribute units in flow contract',
            'producer_scope': 'Candidate source references; a reference may be a type or call site, not proof of execution.',
            'attributes_or_labels': ['session.id', 'app.visit.id', 'app.flow.id', 'app.flow.name', 'app.flow.attempt', 'app.flow.record', 'app.flow.stage', 'app.flow.outcome', 'app.flow.reason', 'app.provenance', 'app.client.version', 'app.media.session.id'] + (['app.realtime.trigger'] if name in ('realtime.connect', 'realtime.reconnect') else []) + (['app.realtime.recovery.duration_ms'] if name == 'realtime.reconnect' else []),
            'attribute_scope': 'Flow core when applicable. Legacy and media operation profiles use the bounded contract and referenced producer; optional fields are not guaranteed.',
            'attribute_contract': 'contracts/telemetry-flow-v1.json#fields',
            'frequency': ('bounded sample/checkpoint; not a user action' if name in ('media.sample', 'voice.audio.sample', 'telemetry.export.health') else 'per logical action/attempt or bounded legacy phase'),
            'storage': 'private Tempo', 'consumers': consumers(name, 'span/event', name in contract['fields']['app.flow.name']['values']),
            'decision': 'change' if name == 'api.request' else 'keep',
            'reason': 'Successful unscoped presence/auth-session polling is omitted; errors, DELETE and action-bound requests remain.' if name == 'api.request' else 'Keep existing flow/legacy compatibility; allowlisting and source references do not prove live storage.',
            'delivery': {**delivery('client-relay'), 'boundary': 'Client SDK -> authenticated session/origin/generation-bound relay sanitization -> Collector -> private Tempo'}}
        if name == 'audio.input.switch':
            signal.update(AUDIO_INPUT_RELAY_CONTRACT)
        if name == 'desktop.update':
            signal.update(DESKTOP_UPDATE_RELAY_CONTRACT)
        if name == 'voice.disconnect':
            signal.update(VOICE_DISCONNECT_RELAY_CONTRACT)
        if name == 'voice.volume.preference':
            signal.update(VOLUME_PREFERENCE_RELAY_CONTRACT)
        result.append(signal)
    result = [variant for row in result for variant in separate_audio_samples(row)]
    path = root / 'backend/internal/observability/trace_http/application_events.go'
    for route, event in re.findall(r'"((?:GET|POST|PUT|PATCH|DELETE) /[^"]+)":\s*"([^"]+)"', path.read_text(encoding='utf-8')):
        events = [event]
        owners = [producer(path)]
        frequency = 'once on mapped HTTP completion (2xx /4xx /5xx), including idempotent acceptance'
        if route == 'PATCH /api/v1/admin/guild-settings':
            actions = path.with_name('guild_actions.go')
            events = re.findall(r'recordNamedEvent\(span, "([^"]+)", status\)', actions.read_text(encoding='utf-8'))
            owners.append(producer(actions))
            frequency = ('once per selected field-presence flag on HTTP completion (2xx /4xx /5xx); '
                         'name flag defaults when the handler has not set flags')
        for event in events:
            result.append({'scenario': scenario(event + ' ' + route), 'producer': owners,
                'source_name': event, 'exported_name': [event, event + '.rejected', event + '.failed'],
                'type': 'span/event', 'unit': 'event timestamp ns', 'attributes_or_labels': ['fixed event name; no event body', 'http.route', 'http.request.method', 'http.response.status_code'],
                'frequency': frequency,
                'route': route, 'storage': 'private Tempo', 'consumers': consumers(event, 'span/event'),
                'decision': 'keep', 'reason': 'Normalized business acceptance/outcome without raw URL, message/search text or recipient fan-out.',
                'delivery': {**delivery('OTLP-trace'), 'boundary': 'Server HTTP span -> bounded OTel exporter -> Collector -> private Tempo'}})
    return result
