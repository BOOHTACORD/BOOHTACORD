"""Bounded maintenance/read/write faults, live cancellation, then manual recovery."""
import time
from tools.qa.login_privacy.client import kdf_count
from .observe import cookies, healthy, idle_kdf, record, require, unavailable
from .wire import cancel_waiter, slow_body


def run(stack, client, rows):
    for table in ('maintenance_admission', 'users', 'sessions'):
        stack.restart()
        before = kdf_count()
        sessions, original = stack.session_count(), cookies(client)
        with stack.lock(table):
            value = client.login('qa_admin', stack.password)
            unavailable(value, 'MAINTENANCE_UNAVAILABLE' if table == 'maintenance_admission' else 'AUTH_UNAVAILABLE')
            require(4500 <= value['milliseconds'] < 7000)
        # Releasing the lock after the response must not create a late session.
        time.sleep(.2)
        delta = kdf_count()-before
        require(delta == (1 if table == 'sessions' else 0))
        require(stack.session_count() == sessions and cookies(client) == original)
        idle_kdf()
        record(rows, 'locked-'+table, value, kdf_work=delta, session_delta=0)
        healthy(stack, client, 'recovered-'+table, rows)
    stack.restart()
    before = kdf_count()
    sessions, original = stack.session_count(), cookies(client)
    with stack.paused():
        value = client.login('qa_admin', stack.password)
        unavailable(value, 'MAINTENANCE_UNAVAILABLE')
        require(4500 <= value['milliseconds'] < 7000)
    time.sleep(.2)
    require(stack.session_count() == sessions and cookies(client) == original and kdf_count() == before)
    idle_kdf()
    record(rows, 'paused-database', value, kdf_work=0, session_delta=0)
    healthy(stack, client, 'recovered-database', rows)
    for table in ('users', 'sessions'):
        stack.restart()
        before, sessions = kdf_count(), stack.session_count()
        with stack.lock(table):
            cancel_waiter(stack, table)
        time.sleep(.2)
        delta = kdf_count()-before
        require(stack.session_count() == sessions and delta == (1 if table == 'sessions' else 0))
        idle_kdf()
        rows.append({'case': 'cancelled-'+table, 'status': 'CLIENT_CLOSED',
                     'waiters_after_cancel': 0, 'session_delta': 0, 'kdf_work': delta})
        healthy(stack, client, 'recovered-cancel-'+table, rows)
    for name, malformed, foreign, status, code in (
            ('slow-body', False, False, 503, 'AUTH_UNAVAILABLE'),
            ('malformed-body', True, False, 400, 'VALIDATION_FAILED'),
            ('foreign-origin', False, True, 403, 'FORBIDDEN')):
        stack.restart()
        before, sessions, original = kdf_count(), stack.session_count(), cookies(client)
        value = slow_body(stack, malformed=malformed, foreign_origin=foreign)
        if status == 503:
            unavailable(value, code)
            require(4500 <= value['milliseconds'] < 7000)
        else:
            require(value['status'] == status and value['body']['error']['code'] == code)
            require(value['milliseconds'] < 5000 and not value['headers'].get('Retry-After'))
            require(not value['headers'].get('Set-Cookie') and value['headers'].get('Cache-Control') == 'no-store')
        time.sleep(.2)
        require(stack.session_count() == sessions and kdf_count() == before and cookies(client) == original)
        idle_kdf()
        record(rows, name, value, session_delta=0, kdf_work=0)
        healthy(stack, client, 'recovered-'+name, rows)
