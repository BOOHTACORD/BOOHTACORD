"""Read-only, room-scoped Twirp calls to the inspected private LiveKit container."""
import base64
import hashlib
import hmac
import http.client
import ipaddress
import json
import time

from tools.release.bundle.manifest import require


def encode(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=')


class RoomService:
    def __init__(self, ip, key, secret):
        address = ipaddress.IPv4Address(ip)
        require(address.is_private and not address.is_loopback and key and secret,
                'Private LiveKit endpoint unavailable')
        self.ip = str(address)
        self.key = key
        self.secret = secret.encode()

    def _authorization(self, room):
        now = int(time.time())
        grant = {'roomList': True} if room is None else {'roomAdmin': True, 'room': room}
        claims = {'iss': self.key, 'sub': 'release-continuity', 'nbf': now, 'exp': now + 30, 'video': grant}
        body = encode(b'{"alg":"HS256","typ":"JWT"}') + b'.' + encode(json.dumps(claims).encode())
        signature = encode(hmac.new(self.secret, body, hashlib.sha256).digest())
        return 'Bearer ' + (body + b'.' + signature).decode('ascii')

    def _list(self, method, field, room=None):
        connection = http.client.HTTPConnection(self.ip, 7880, timeout=3)
        try:
            payload = {} if room is None else {'room': room}
            connection.request('POST', '/twirp/livekit.RoomService/' + method, json.dumps(payload),
                               {'Content-Type': 'application/json', 'Authorization': self._authorization(room)})
            response = connection.getresponse()
            require(response.status == 200, 'Voice observation rejected')
            data = response.read(1048577)
            require(len(data) <= 1048576, 'Voice observation too large')
            result = json.loads(data)
            require(isinstance(result, dict) and set(result) <= {field}, 'Invalid voice response')
            rows = result.get(field, [])
            require(isinstance(rows, list), 'Invalid voice list')
            return rows
        finally:
            connection.close()

    def rooms(self):
        return self._list('ListRooms', 'rooms')

    def people(self, room):
        return self._list('ListParticipants', 'participants', room)
