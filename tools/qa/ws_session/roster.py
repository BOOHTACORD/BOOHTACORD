"""One real ICE/data-connected peer; SFU failure must never look like an empty room."""
import json
import selectors
import subprocess
import time
from .client import Client
from .measure import active, drain, healthy, require, until
from .peer_failure import PeerOperationFailure


class Peer:
    def __init__(self, root):
        self.process = subprocess.Popen(['node', str(root/'tools/qa/ws_session/sfu_peer.mjs')],
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                        text=True, bufsize=1)

    def ask(self, op, **args):
        self.process.stdin.write(json.dumps(dict(op=op, **args))+'\n');self.process.stdin.flush()
        with selectors.DefaultSelector() as selector:
            selector.register(self.process.stdout, selectors.EVENT_READ)
            require(bool(selector.select(45)))
        value = json.loads(self.process.stdout.readline())
        if 'error' in value:
            error = PeerOperationFailure(value)
            print('stage=ws-peer-'+error.kind+' metadata='+json.dumps(vars(error)), flush=True)
            raise error
        return value

    def close(self):
        if self.process.poll() is None:
            self.process.stdin.write('{"op":"exit"}\n');self.process.stdin.flush()
            try:self.process.wait(timeout=8)
            except subprocess.TimeoutExpired:self.process.kill();self.process.wait(timeout=3)
        self.process.stdin.close();self.process.stdout.close()


def run(root, stack, driver, rows):
    print('stage=ws-roster-setup', flush=True)
    client = Client()
    require(client.request('POST', '/api/v1/auth/login', {'login':'qa_admin','password':stack.password})['status'] == 204)
    print('stage=ws-roster-authenticated', flush=True)
    category = client.request('POST', '/api/v1/admin/categories', {'name':'WS acceptance'})
    require(category['status'] == 201)
    channel = client.request('POST', '/api/v1/admin/categories/'+category['body']['id']+'/channels',
                             {'name':'WS voice', 'kind':'VOICE'})
    require(channel['status'] == 201)
    lease = client.request('POST', '/api/v1/voice/channels/'+channel['body']['id']+'/leases', {})
    require(lease['status'] == 201)
    print('stage=ws-roster-lease-created', flush=True)
    lease_id = lease['body']['id']
    def credential():
        value = client.request('POST', '/api/v1/voice/leases/'+lease_id+'/credential')
        print('stage=ws-roster-credential-status-'+str(value['status']), flush=True)
        require(value['status'] == 200)
        return {'url':value['body']['url'], 'token':value['body']['token']}
    peer = Peer(root)
    try:
        print('stage=ws-roster-peer-connect', flush=True)
        require(peer.ask('connect', **credential())['connected'])
        print('stage=ws-roster-peer-connected', flush=True)
        ids = healthy(driver, [client.cookie], roster=True)
        def observed_member():
            return any(not row['unavailable'] and row['participants'] == 1
                       for row in driver.ask('snapshot', ids=ids)[0]['samples'])
        until(observed_member, 15)
        print('stage=ws-roster-member-observed', flush=True)
        rows.append(dict(case='roster-real-peer', participants=1, active=active()))
        before = len(driver.ask('snapshot', ids=ids)[0]['samples'])
        stack.sfu(False)
        # Expire the250ms SFU observation before requesting the explicit error.
        time.sleep(.4)
        response = client.request('GET', '/api/v1/voice/participants')
        require(response['status'] == 503 and response['body']['error']['code'] == 'VOICE_PRESENCE_UNAVAILABLE')
        until(lambda: any(row['unavailable'] for row in driver.ask('snapshot', ids=ids)[0]['samples'][before:]), 15)
        samples = driver.ask('snapshot', ids=ids)[0]['samples'][before:]
        require(all(row['unavailable'] or row['participants'] == 1 for row in samples))
        rows.append(dict(case='sfu-unavailable', http_status=503, unavailable=True, false_empty=0))
        peer.ask('disconnect')
        stack.sfu(True)
        recovery_start = len(driver.ask('snapshot', ids=ids)[0]['samples'])
        require(peer.ask('connect', **credential())['connected'])
        until(lambda: any(not row['unavailable'] and row['participants'] == 1
                          for row in driver.ask('snapshot', ids=ids)[0]['samples'][recovery_start:]), 15)
        response = client.request('GET', '/api/v1/voice/participants')
        require(response['status'] == 200 and sum(len(c['participants']) for c in response['body']['channels']) == 1)
        rows.append(dict(case='sfu-recovered', http_status=200, participants=1))
    finally:
        peer.close()
        client.request('DELETE', '/api/v1/voice/leases/'+lease_id)
        drain(driver)
