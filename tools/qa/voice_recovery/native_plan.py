"""Finite fault selection and validation of the native runner's actual result."""


def outage_roles(kind):
    plans = {'api': ('api',), 'sfu': ('sfu',), 'both': ('api', 'sfu')}
    if kind not in plans:
        raise ValueError('Unknown native outage case')
    return plans[kind]


def validate_scenario(report, roles):
    if not isinstance(report, dict) or roles not in {('api',), ('sfu',), ('api', 'sfu')}:
        raise ValueError('Native recovery result and owned fault required')
    if report.get('status') != 'PASS' or report.get('outage_roles') != list(roles):
        raise ValueError('Native recovery did not execute the requested fault')
    for key, minimum in [('observed_outage_seconds', 120), ('stable_pair_seconds', 10)]:
        value = report.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not minimum <= value < float('inf'):
            raise ValueError('Missing actual outage/stability duration')
    for key in ['original_channel', 'listener_preserved', 'deafen_preserved',
                'mute_after_undeafen', 'no_late_rejoin_after_leave']:
        if report.get(key) is not True:
            raise ValueError('Native recovery invariant was not observed')
    sfu = 'sfu' in roles
    if report.get('new_lease') is not sfu or report.get('same_room') is not (not sfu):
        raise ValueError('Native Room/lease result disagrees with the requested fault')
    if report.get('microphone_capture') is not False or report.get('human_audibility') != 'NOT_RUN':
        raise ValueError('Listener-only test cannot claim physical audio acceptance')
