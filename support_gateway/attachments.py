"""Accepted jobs own their staged blobs through the immutable journal payload."""
import hashlib
import json
import os
import re
import time

from .policy import require


def expire(store):
    # The same lock covers upload, validation, INSERT/commit and unlink. Reading
    # the committed payload also protects jobs accepted before this upgrade.
    with store.lock:
        live = set()
        for row in store.db.execute(
            "SELECT tenant,operation,payload FROM jobs WHERE state IN ('pending','uncertain')"
        ):
            for index in range(len(json.loads(row['payload'])['files'])):
                live.add(store.blob(row['tenant'], row['operation'], index))
        cutoff = time.time() - 86400
        for path in store.root.iterdir():
            if path in live or not re.fullmatch(r'[a-f0-9]{32}(?:\.new)?', path.name):
                continue
            try:
                if path.lstat().st_mtime < cutoff:
                    path.unlink(missing_ok=True)
            except FileNotFoundError:
                continue


def stage(store, tenant, operation, index, body, digest):
    target = store.blob(tenant, operation, index)
    with store.lock:
        job = store.db.execute(
            'SELECT state,payload FROM jobs WHERE tenant=? AND operation=?', (tenant, operation)
        ).fetchone()
        if job:
            files = json.loads(job['payload'])['files']
            require(0 <= index < len(files))
            require(files[index]['sha256'] == digest and files[index]['size'] == len(body))
            if job['state'] not in ('pending', 'uncertain'):
                return
        used = sum(p.lstat().st_size for p in store.root.iterdir()
                   if p != target and re.fullmatch('[a-f0-9]{32}', p.name))
        require(used + len(body) <= 512_000_000)
        temporary = target.with_suffix('.new')
        fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'wb') as out:
            out.write(body)
            out.flush()
            os.fsync(out.fileno())
        os.replace(temporary, target)
        directory = os.open(store.root, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)


def intact(path, item):
    if path.is_symlink() or not path.is_file() or path.stat().st_size != item['size']:
        return False
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest() == item['sha256']


def repair_request(store, tenant):
    """Offer one authenticated, rate-limited repair without replaying a message."""
    with store.lock, store.db:
        now = int(time.time())
        rows = store.db.execute("""
            SELECT j.* FROM jobs j JOIN retries r ON r.job=j.id
            LEFT JOIN repairs a ON a.job=j.id
            WHERE j.tenant=? AND j.state='pending' AND r.reason='attachment_unavailable'
              AND json_extract(j.payload,'$.consent_version')=? AND coalesce(a.due,0)<=?
            ORDER BY coalesce(a.due,0),j.id""", (tenant, store.notice(), now))
        for row in rows:
            for index, item in enumerate(json.loads(row['payload'])['files']):
                path = store.blob(tenant, row['operation'], index)
                if intact(path, item):
                    continue
                store.db.execute('INSERT OR REPLACE INTO repairs VALUES(?,?)', (row['id'], now + 60))
                return dict(operation_id=row['operation'], conversation=row['conversation'],
                            index=index, sha256=item['sha256'])
