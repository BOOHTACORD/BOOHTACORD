"""Bounded local readback of matching manual leave events. No raw session data."""
from hashlib import sha256
import re
import tempfile
from uuid import UUID

from tools.release.delivery.commands import execute
from tools.release.bundle.manifest import require


def binding(room, person):
    lease = person.get('identity', '').removeprefix('voice-lease:')
    channel = room['name'].removeprefix('voice:')
    sid = person['sid']
    if not person.get('identity', '').startswith('voice-lease:') or not re.fullmatch(r'PA_[A-Za-z0-9_-]{1,64}', sid):
        return None
    try:
        if str(UUID(lease)) != lease or str(UUID(channel)) != channel:
            return None
    except ValueError:
        return None
    return sha256(f'v1:{lease}:{channel}:{sid}'.encode()).hexdigest()


class LeaveAudit:
    def __init__(self):
        self.container_id = None

    def _query(self, sql, limit):
        args = ['docker', 'exec', '-i', '-e',
                'PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=900',
                self.container_id, 'sh', '-c',
                'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -X -v ON_ERROR_STOP=1 -Atq']
        with tempfile.TemporaryFile() as stream:
            stream.write(sql.encode('ascii'))
            stream.seek(0)
            return execute(args, 2, stdin=stream, capture_limit=limit).decode('ascii').splitlines()

    def floor(self):
        from ..observation import container
        self.container_id = container('postgres')
        row, = self._query('SELECT coalesce(max(id), 0) FROM public.audit_events;', 32)
        require(re.fullmatch(r'[0-9]{1,19}', row) and int(row) < 2**63, 'Invalid voice audit cursor')
        return int(row)

    def matches(self, floor, proofs):
        require(type(floor) is int and 0 <= floor < 2**63 and 1 <= len(proofs) <= 256
                and all(re.fullmatch('[a-f0-9]{64}', key) for key in proofs),
                'Invalid voice proof request')
        ordered = sorted(proofs)
        keys = ','.join("'" + key + "'" for key in ordered)
        # Query only a bounded suffix of the indexed primary key. Do not advance
        # the cursor on reads: concurrent transactions may commit out of order.
        query = f"""WITH candidates AS (
            SELECT metadata->>'leave_proof' AS proof FROM public.audit_events
            WHERE id > {floor} AND id > (SELECT max(id) - 4096 FROM public.audit_events)
              AND event_type = 'VOICE_LEASE_RELEASED'
              AND created_at >= now() - interval '30 seconds'
        ) SELECT ordinal FROM unnest(ARRAY[{keys}]) WITH ORDINALITY AS p(proof, ordinal)
          WHERE p.proof IN (SELECT proof FROM candidates);"""
        result = set()
        for row in self._query(query, 1280):
            require(row.isdecimal() and 1 <= int(row) <= len(ordered), 'Invalid voice audit result')
            key = ordered[int(row) - 1]
            require(key not in result, 'Duplicate voice audit result')
            result.add(key)
        return result
