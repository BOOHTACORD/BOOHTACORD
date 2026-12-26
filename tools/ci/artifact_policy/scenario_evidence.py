"""Authenticate companion sets on publication and restore, including failed jobs."""
from . import capture_data as data
from tools.ci.flutter_gates.scenario_inventory import FILES, PARTS, STATES, SUFFIXES, geometry


ACTIONS = frozenset("""
openGuild openRoles openChannels openAudit openMedia openReadiness openMembers openMenu createText selectArchive selectClose cancel confirm
changeTarget holdResponse releaseResponse failResponse emptyResponse refresh
editMember changeMember enterFixtureName openSetup pressEnter verifyNoMutation
verifyMutation verifyDisabled verifyFocus wait
""".split())
LABELS = (
    None, 'Создать', 'Отмена', 'Архивировать', 'Закрыть', 'Архивировать…', 'Закрыть…',
    'Действия с объектом', 'Гильдия', 'Участники', 'Роли', 'Каналы', 'Аудит',
    'Медиа', 'Готовность', 'Обновить', 'Активен', 'Применить', 'Не сохранено',
    'Сервисы готовы', 'Дерево каналов', 'Проверяем…', 'Заблокировать',
)
ROLES = ('menu', 'menuItem', 'dialog', 'tabBar', 'tab', 'loadingSpinner', 'alertDialog', 'none')
FLAGS = ('focused', 'enabled', 'button', 'tap')


def expected_steps(key, state):
    if key.startswith('flutter-admin-'):
        tabs = ['open' + key.split('-')[2].capitalize()]
        return tabs + {
            'loading': ['holdResponse'], 'error': ['holdResponse', 'failResponse'],
            'empty': ['emptyResponse'], 'dirty': ['editMember'],
            'conflict': ['editMember', 'changeMember', 'refresh'],
        }.get(state, [])
    if key.startswith('flutter-screen-'):
        return ['openSetup']
    return {
        'ready': ['createText'], 'busy': ['confirm', 'verifyDisabled'],
        'menu': ['openMenu'], 'confirmation': [
            'selectArchive' if key.endswith('archive') else 'selectClose', 'verifyFocus'],
        'stale': ['changeTarget', 'verifyNoMutation'],
        'accepted': ['confirm', 'verifyMutation'],
    }[state]


def _nodes(nodes):
    data.require(type(nodes) is list and 0 < len(nodes) <= 4096)
    for index, node in enumerate(nodes):
        data.require(type(node) is dict and set(node) == {'parent', 'label', 'role', *FLAGS}
                     and node['role'] in ROLES and node['label'] in LABELS
                     and all(type(node[key]) is bool for key in FLAGS)
                     and type(node['parent']) is int
                     and (-1 if not index else 0) <= node['parent'] < index)


def validate(files, identity, *, success):
    """Files are verified logical paths, including deduplicated restored payloads."""
    if identity['component'] != 'flutter':
        return
    extras = {key for key in files if key.endswith('.json')} - {'capture-publication.json'}
    data.require(extras <= set(FILES))
    for key, state in STATES.items():
        group = {suffix: files.get(key + '.' + suffix) for suffix in SUFFIXES}
        if not success and not any(group.values()):
            continue
        data.require(all(group.values()))
        parts = {s: data.payload(path, path.suffix) for s, path in group.items()}
        manifest, actions, semantics = [data.strict_json(parts[k + '.json'][0])
                                        for k in ('manifest', 'actions', 'semantics')]
        common = {'checkpoint': key, 'source_revision': identity['source_revision']}
        for row in (manifest, actions, semantics):
            data.require(type(row) is dict and all(row.get(k) == v for k, v in common.items()))
        platform, viewport, dpr, scale = geometry(key)
        verdict = manifest.get('verdict')
        data.require(verdict == 'PASS' or (not success and verdict == 'FAIL'))
        observed = manifest.get('observed')
        data.require(observed == state if verdict == 'PASS' else observed in ('loading', 'unmatched'))
        data.require(manifest == {
            **common, 'scenario': key.split('-')[1], 'scenario_version': 1,
            'source_dirty': identity.get('source_dirty', False),
            'fixture_revision': 'synthetic-v1', 'level': 'widget-fixture',
            'native_runtime': 'NOT_RUN', 'platform': platform, 'viewport': viewport,
            'dpr': dpr, 'text_scale': scale, 'expected': state, 'observed': observed,
            'verdict': verdict, 'digests': {s: parts[s][1] for s in PARTS},
            **{k: identity[k] for k in ('run_id', 'run_attempt', 'namespace')},
        })
        data.require(type(manifest['source_dirty']) is bool and type(manifest['scenario_version']) is int
                     and type(manifest['text_scale']) in (int, float))
        png = parts['png'][0]
        data.require([int.from_bytes(png[i:i + 4], 'big') for i in (16, 20)]
                     == [side * dpr for side in viewport])
        steps = actions.get('actions')
        data.require(actions == {**common, 'actions': steps, 'wait': verdict}
                     and type(steps) is list and 1 <= len(steps) <= 128
                     and all(type(item) is str and item in ACTIONS for item in steps))
        if verdict == 'PASS':
            pending = iter(steps)
            data.require(steps[-1] == 'wait' and all(step in pending for step in expected_steps(key, state)))
        data.require(set(semantics) == {*common, 'nodes'})
        _nodes(semantics['nodes'])
