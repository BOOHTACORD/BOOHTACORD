"""Actual full source store and unmodified300s recovery, never fake-clock/reset."""
import concurrent.futures
import time
from .client import logical
from .measure import denied, kdf_count, metric, require, safe, success, until


def saturation():
    return metric('voice_platform_rate_limit_saturation_total', 'login_source')


def run(stack, rows, started, clients):
    before, sessions = kdf_count(), stack.session_count()
    active = int(metric('voice_platform_rate_limit_sources_active', 'login_source'))
    capacity = int(metric('voice_platform_rate_limit_sources_capacity', 'login_source'))
    require(capacity == 10000 and 0 < active < capacity)
    def fill(index):
        safe(logical(10000+index).malformed(), 429)
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as executor:
        list(executor.map(fill, range(capacity-active)))
    latest_seed = time.monotonic()
    require(latest_seed-started < 149)
    active = metric('voice_platform_rate_limit_sources_active', 'login_source')
    require(active == capacity and kdf_count() == before and stack.session_count() == sessions)
    rows.append(dict(case='source-store-full', active=active, capacity=capacity))
    for name, client in [('protected-source-kept', clients[0]), ('existing-source-kept', clients[1])]:
        baseline = saturation()
        result = safe(client.malformed(), 429)
        delta = saturation()-baseline
        require(delta == 0)
        rows.append(dict(case=name, status=result['status'], saturation_delta=delta))
    baseline = saturation()
    denied(rows, 'fresh-source-denied', logical(30000))
    rows[-1]['saturation_delta'] = saturation()-baseline
    require(rows[-1]['saturation_delta'] == 1)
    print('stage=nat-source-store-full', flush=True)
    until(started+150)
    denied(rows, 'midpoint-source', clients[0], age=time.monotonic()-started)
    denied(rows, 'midpoint-global', clients[1], age=time.monotonic()-started)
    require(all(0 < row['retry'] <= 151 for row in rows[-2:]))
    # The last-created store entry also gets its complete actual300s window.
    # Neither API nor DB is restarted between exhaustion, midpoint and recovery.
    until(latest_seed+301)
    success(stack, rows, 'source-recovered', clients[0])
    before = kdf_count()
    safe(clients[1].malformed(), 400)
    require(kdf_count() == before)
    rows.append(dict(case='global-recovered', status=400, kdf=0))
    baseline = saturation()
    safe(logical(30000).malformed(), 400)
    delta = saturation()-baseline
    require(kdf_count() == before and delta == 0)
    rows.append(dict(case='capacity-recovered-source', status=400, kdf=0,
                     saturated_delta=delta, age=time.monotonic()-latest_seed))
