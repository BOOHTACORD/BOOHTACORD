"""Recognize the scoped voice-event regex without treating all traces as consumed."""


def voice_event_consumer(name, kind, document, panel, path):
    query = ' '.join(target.get('query', '') for target in panel.get('targets', []))
    if (kind == 'span/event' and name.startswith('app.voice.') and document.get('uid') == 'boohtacord-traces'
            and panel.get('id') == 26 and 'event:name =~ "app[.]voice[.].*"' in query):
        return {'path': path, 'dashboard_uid': document['uid'], 'panel': 26,
                'scope': 'Only traces with matching user and session; event visibility is sampled.'}
    return None
