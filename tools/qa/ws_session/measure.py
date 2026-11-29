"""Aggregate stop conditions and bounded polling, never private identifiers."""
import re
import time
import urllib.request


def require(value):
    if not value:
        raise AssertionError('WS/session acceptance differs')


def metrics():
    with urllib.request.urlopen('http://127.0.0.1:4820/metrics', timeout=8) as response:
        raw = response.read(2_000_001)
    require(len(raw) <= 2_000_000)
    return dict((line.split()[0], float(line.split()[1])) for line in raw.decode().splitlines()
                if line and not line.startswith('#'))


def active():
    return metrics()['voice_platform_realtime_connections_active{scope="authenticated"}']


def until(predicate, seconds=8):
    deadline = time.monotonic()+seconds
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(.05)
    raise AssertionError('Bounded WS observation did not arrive')


def healthy(driver, cookies, **options):
    values = driver.ask('dial', cookies=cookies, **options)
    require(all(row['status'] == 101 for row in values))
    ids = [row['id'] for row in values]
    until(lambda: all(row['ready'] and not row['closed'] for row in driver.ask('snapshot', ids=ids)))
    return ids


def drain(driver):
    driver.ask('reset', abort=True)
    until(lambda: active() == 0)


def overflow(rows):
    require(all(row['status'] == 429 and row['code'] == 'REALTIME_LIMITED' and
                row['retry'] == '1' and not row['cookie'] and row['cache'] == 'no-store' for row in rows))


def resources():
    values = metrics()
    result = {'rss_bytes': values['process_resident_memory_bytes'], 'fds': values['process_open_fds'],
              'goroutines': values['go_goroutines']}
    require(result['rss_bytes'] < 700*1024*1024 and result['fds'] < 1400 and result['goroutines'] < 6000)
    return result


def finite():
    allowed = {'scope': {'authenticated', 'public'}, 'capability': {'both', 'neither', 'roster_only', 'maintenance_only'},
               'outcome': {'replayed', 'resync_required', 'rejected'}, 'stage': {'before_handler', 'handler'}}
    values = metrics()
    selected = [key for key in values if key.startswith('voice_platform_realtime_')]
    for key in selected:
        for name, value in re.findall(r'(\w+)="([^"]*)"', key):
            if name == 'le':
                require(value == '+Inf' or re.fullmatch(r'\d+(\.\d+)?([eE][+-]?\d+)?', value))
            else:
                require(name in allowed and value in allowed[name])
    return len(selected)
