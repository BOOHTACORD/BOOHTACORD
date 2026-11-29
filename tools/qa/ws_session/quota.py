"""Race actual default2/session,5/account and500/process quotas before upgrade."""
import time
from .client import Client
from .measure import active, drain, healthy, metrics, overflow, require, resources, until


def race(driver, cookies, admitted, denied):
    result = driver.ask('dial', cookies=cookies)
    accepted = [row for row in result if row['status'] == 101]
    rejected = [row for row in result if row['status'] == 429]
    require(len(accepted) == admitted and len(rejected) == denied)
    overflow(rejected)
    ids = [row['id'] for row in accepted]
    until(lambda: all(row['ready'] and not row['closed'] for row in driver.ask('snapshot', ids=ids)))
    until(lambda: active() == admitted)
    return ids


def run(stack, driver, rows):
    require(active() == 0)
    baseline = metrics()
    cookie = stack.cookies[0][0]
    ids = race(driver, [cookie]*20, 2, 18)
    rows.append(dict(case='session-race', accepted=2, denied=18, active=active()))
    driver.ask('close', ids=[ids[0]])
    until(lambda: active() == 1)
    healthy(driver, [cookie])
    until(lambda: active() == 2)
    rows.append(dict(case='session-release-reconnect', active=active()))
    drain(driver)
    ids = race(driver, stack.cookies[0][:3]*4, 5, 7)
    overflow(driver.ask('dial', cookies=[stack.cookies[0][3]]))
    rows.append(dict(case='account-race', accepted=5, denied=8, active=active()))
    driver.ask('close', ids=[ids[0]], abort=True)
    until(lambda: active() == 4)
    healthy(driver, [stack.cookies[0][3]])
    until(lambda: active() == 5)
    rows.append(dict(case='account-abort-reconnect', active=active()))
    drain(driver)
    client = Client(cookie)
    for _ in range(20):
        require(client.request('GET', '/api/v1/realtime')['status'] == 426)
    values = driver.ask('dial', cookies=[cookie]*10, origin='https://foreign.invalid')
    require(all(row['status'] == 403 and not row['cookie'] for row in values))
    values = driver.ask('dial', cookies=['vp_session=invalid']*10)
    require(all(row['status'] == 401 and not row['cookie'] for row in values))
    until(lambda: active() == 0)
    healthy(driver, stack.cookies[0][:2]*2+stack.cookies[0][2:3])
    until(lambda: active() == 5)
    rows.append(dict(case='failed-upgrades-clean', malformed=20, foreign=10, invalid=10, active=active()))
    drain(driver)
    slots = [cookies[:2]*2+cookies[2:3] for cookies in stack.cookies]
    flat = [cookie for account in slots for cookie in account]
    for count in (1, 10, 100):
        healthy(driver, flat[:count])
        until(lambda: active() == count)
        time.sleep(1)
        rows.append(dict(case='ramp-'+str(count), active=active(), resources=resources()))
        drain(driver)
    ids = healthy(driver, flat[:490])
    until(lambda: active() == 490)
    values = driver.ask('dial', cookies=[stack.cookies[index][0] for index in range(98, 128)])
    admitted = [row for row in values if row['status'] == 101]
    rejected = [row for row in values if row['status'] == 429]
    require(len(admitted) == 10 and len(rejected) == 20)
    overflow(rejected)
    until(lambda: active() == 500)
    overflow(driver.ask('dial', cookies=[stack.cookies[139][3]]))
    samples = []
    for _ in range(10):
        require(active() == 500)
        values = resources()
        values['database_connections'] = int(stack.sql("SELECT count(*) FROM pg_stat_activity WHERE datname='qa'"))
        require(values['database_connections'] < 64)
        samples.append(values)
        time.sleep(1)
    rows.append(dict(case='global-race', preloaded=490, accepted=10, denied=21, active=500,
                     hold_seconds=10, resources={key: max(s[key] for s in samples) for key in samples[0]}))
    driver.ask('close', ids=[ids[0]])
    until(lambda: active() == 499)
    healthy(driver, [flat[0]])
    until(lambda: active() == 500)
    rows.append(dict(case='global-release-reconnect', active=active()))
    drain(driver)
    current = metrics()
    accepted = current['voice_platform_realtime_connections_total']-baseline['voice_platform_realtime_connections_total']
    rejected = current['voice_platform_realtime_connections_rejected_total']-baseline['voice_platform_realtime_connections_rejected_total']
    require(accepted == 626 and rejected == 47)
    cpu = current['process_cpu_seconds_total']-baseline['process_cpu_seconds_total']
    require(cpu >= 0)
    rows.append(dict(case='quota-baseline', active=active(), accepted=accepted, rejected=rejected, cpu_seconds=cpu))
