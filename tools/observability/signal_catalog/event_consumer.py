"""Recognize bounded event selectors and the scoped legacy voice selector."""
import re

FINITE_EVENT = re.compile(r'(?:[A-Za-z0-9_()|?^$]|\[\.\])+')
RAW_SELECTOR = re.compile(r'\bevent:name\s*=~\s*`([^`]+)`')


def finite_match(name, query):
    for pattern in RAW_SELECTOR.findall(query):
        if pattern.startswith('^') and pattern.endswith('$') and FINITE_EVENT.fullmatch(pattern):
            try:
                if re.fullmatch(pattern, name):
                    return True
            except re.error:
                continue
    return False


def event_consumer(name, kind, document, panel, path):
    if kind != 'span/event':
        return None
    query = ' '.join(target.get('query', '') for target in panel.get('targets', []))
    edge = {'path': path, 'dashboard_uid': document['uid'], 'panel': panel['id']}
    if (name.startswith('app.voice.') and document.get('uid') == 'boohtacord-traces'
            and panel.get('id') == 26 and 'event:name =~ "app[.]voice[.].*"' in query):
        return {**edge, 'scope': 'Only traces with matching user and session; event visibility is sampled.'}
    if finite_match(name, query):
        return edge
    return None
