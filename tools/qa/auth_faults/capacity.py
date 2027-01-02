"""Twelve real KDF requests under an owned CPU quota, with unchanged cost/slots."""
import concurrent.futures
import threading
import time
from tools.qa.login_privacy.client import Client
from .observe import cookies, healthy, idle_kdf, record, require, unavailable


def wait_for_lookups(stack):
    # A client barrier alone does not align TLS, admission and account lookup.
    deadline = time.monotonic() + 2.5
    while stack.waiting('users') != 12:
        require(time.monotonic() < deadline)
        time.sleep(.025)


def run(stack, client, rows):
    print('stage=auth-healthy', flush=True)
    stack.restart_for_capacity()
    healthy(stack, client, 'healthy-login', rows)
    print('stage=auth-capacity', flush=True)
    before, rejected = idle_kdf()
    sessions = stack.session_count()
    original = cookies(client)
    barrier = threading.Barrier(12)
    def worker(index):
        candidate = Client()
        barrier.wait(timeout=10)
        return candidate.login('qa_burst_'+str(index), 'synthetic-wrong-password')
    with stack.slow_cpu():
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as executor:
            with stack.lock('users'):
                pending = [executor.submit(worker, index) for index in range(12)]
                wait_for_lookups(stack)
            # Release before joining workers, also on a failed rendezvous.
            observed = [result.result() for result in pending]
    busy = 0
    for value in observed:
        require(value['status'] in (401, 503))
        if value['status'] == 503:
            unavailable(value, 'AUTH_BUSY')
            busy += 1
        else:
            require(value['body']['error']['code'] == 'UNAUTHENTICATED')
            require(not value['headers'].get('Set-Cookie') and not value['headers'].get('Retry-After'))
        require(value['milliseconds'] < 5000)
        record(rows, 'kdf-burst', value)
    after, denied = idle_kdf()
    if busy == 0:
        print('stage=auth-capacity-unsaturated', flush=True)
    require(0 < busy < 12 and after-before == 12-busy and denied-rejected == busy)
    require(stack.session_count() == sessions and cookies(client) == original)
    rows[-1].update(kdf_work=after-before, capacity_rejections=busy, active=0, waiting=0, capacity=4)
    time.sleep(1.05)
    healthy(stack, client, 'capacity-recovered', rows)
