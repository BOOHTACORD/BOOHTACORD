"""Optionally isolate local browser fixtures from unrelated host network changes."""
import shutil
import sys


class IsolationUnavailable(RuntimeError):
    pass


def browser_command(name, command, environment, *, system=None, find=None):
    if environment.get('BOOHTACORD_QA_ISOLATE_BROWSER') != '1':
        return command
    if (not name.startswith('web-') or name in {'web-unit', 'web-build', 'web-screen_profile'}
            or name.startswith('web-real-stack-')):
        return command
    if (system or sys.platform) != 'linux':
        raise IsolationUnavailable('Browser network isolation requires Linux')
    find = find or shutil.which
    unshare, shell, ip = (find(name) for name in ('unshare', 'sh', 'ip'))
    if not all((unshare, shell, ip)):
        raise IsolationUnavailable('Browser network isolation requires unshare, sh and ip')
    return [unshare, '--net', shell, '-c', '"$1" link set lo up && shift && exec "$@"',
            'qa-browser', ip, *command]
