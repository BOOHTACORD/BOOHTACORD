"""Real session-store failures/revocation; no fake clocks, retries or resets."""
import time
from .client import Client
from .measure import active, drain, healthy, require, until


def unavailable(driver, cookie):
    started = time.monotonic()
    result = driver.ask('dial', cookies=[cookie])[0]
    elapsed = time.monotonic()-started
    require(result['status'] == 503 and result['code'] == 'REALTIME_UNAVAILABLE')
    require(result['retry'] == '1' and result['cache'] == 'no-store' and not result['cookie'])
    require(4.5 <= elapsed < 7)
    return elapsed


def run(stack, driver, rows):
    cookie = stack.cookies[0][0]
    ids = healthy(driver, [cookie])
    time.sleep(6)
    state = driver.ask('snapshot', ids=ids)[0]
    require(state['ready'] and not state['closed'] and active() == 1)
    rows.append(dict(case='healthy-beyond-lookup', seconds=6, active=active()))
    drain(driver)
    with stack.lock('sessions'):
        elapsed = unavailable(driver, cookie)
        require(active() == 0)
    rows.append(dict(case='locked-preupgrade', status=503, retry=1, cookie=False,
                     code='REALTIME_UNAVAILABLE', seconds=elapsed, active=active()))
    healthy(driver, [cookie])
    until(lambda: active() == 1)
    rows.append(dict(case='lock-recovered', active=active()))
    drain(driver)
    ids = healthy(driver, [cookie])
    with stack.paused():
        started = time.monotonic()
        elapsed = unavailable(driver, cookie)
        until(lambda: driver.ask('snapshot', ids=ids)[0]['closed'], seconds=4)
        state = driver.ask('snapshot', ids=ids)[0]
        require(state['close_code'] == 1013 and time.monotonic()-started < 10)
        until(lambda: active() == 0)
        rows.append(dict(case='paused-database', status=503, retry=1, cookie=False,
                         code='REALTIME_UNAVAILABLE', seconds=elapsed, close_code=1013, active=active()))
    healthy(driver, [cookie])
    until(lambda: active() == 1)
    rows.append(dict(case='database-recovered', active=active()))
    drain(driver)
    cookies = stack.cookies[0][:2]
    ids = healthy(driver, cookies)
    started = time.monotonic()
    require(Client(cookies[0]).request('POST', '/api/v1/auth/logout')['status'] == 204)
    until(lambda: driver.ask('snapshot', ids=[ids[0]])[0]['closed'], seconds=10)
    state = driver.ask('snapshot', ids=[ids[0]])[0]
    require(state['close_code'] == 1008)
    elapsed = time.monotonic()-started
    refused = driver.ask('dial', cookies=[cookies[0]])[0]
    require(refused['status'] == 401 and not refused['cookie'])
    sibling = driver.ask('snapshot', ids=[ids[1]])[0]
    require(sibling['ready'] and not sibling['closed'])
    until(lambda: active() == 1)
    rows.append(dict(case='session-revoked', close_code=1008, seconds=elapsed,
                     redial=401, cookie=False, sibling_active=1))
    drain(driver)
    rows.append(dict(case='fault-baseline', active=active()))
