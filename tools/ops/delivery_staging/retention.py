"""Report first. Remove only expired transport files under the installer lock."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import stat
import time


def snapshot(fd, owner, now):
    directory = os.fstat(fd)
    if directory.st_uid != owner or stat.S_IMODE(directory.st_mode) != 0o700:
        return {'reason': 'foreign_or_unsafe', 'bytes': None, 'age_seconds': None}, {}
    files = {name: os.stat(name, dir_fd=fd, follow_symlinks=False) for name in os.listdir(fd)}
    newest = max(max(item.st_mtime, item.st_ctime) for item in [directory, *files.values()])
    age = int(now - newest)
    report = {'reason': 'unverified', 'bytes': sum(info.st_size for info in files.values()),
              'age_seconds': max(0, age)}
    if not all(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == owner
               and not info.st_mode & 0o022 for info in files.values()):
        return report, {}
    markers = [name for name in files if re.fullmatch(r'\.transport-v1-[0-9a-f]{40}', name)]
    if len(markers) != 1 or files[markers[0]].st_size or stat.S_IMODE(files[markers[0]].st_mode) != 0o600:
        return report, {}
    source = markers[0].removeprefix('.transport-v1-')
    expected = {markers[0], source + '.release.tar.gz', source + '.installer.tar.gz'}
    if not files.keys() <= expected:
        return report, {}
    report['reason'] = 'resume_window' if age < 4 * 3600 else 'diagnostics' if age < 7 * 86400 else 'expired'
    identities = {name: (info.st_dev, info.st_ino, info.st_size, info.st_ctime_ns, info.st_mtime_ns)
                  for name, info in files.items()}
    return report, identities


def same_directory(path, fd, owner):
    current = os.fstat(fd)
    return (current.st_uid == owner and stat.S_IMODE(current.st_mode) == 0o700
            and os.path.samestat(path.lstat(), current))


def process(path, lock, owner, now, apply):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        row, entries = snapshot(fd, owner, now)
        if row['reason'] != 'expired':
            return row
        with lock.open('rb') as guard:
            try:
                fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return dict(row, reason='installer_busy')
            if not apply:
                return row
            # Our own unlinks refresh the directory timestamps. Check the full
            # age decision before the first unlink, then every remaining identity.
            remaining = entries.copy()
            # Installer first, release archive second, ownership marker last.
            ordered = sorted(entries, key=lambda name: (name.startswith('.'), name))
            for index, name in enumerate(ordered):
                decision, observed = snapshot(fd, owner, now)
                if (observed != remaining or (index == 0 and decision != row)
                        or not same_directory(path, fd, owner)):
                    return dict(row, reason='changed')
                os.unlink(name, dir_fd=fd)
                del remaining[name]
            if os.listdir(fd) or not same_directory(path, fd, owner):
                return dict(row, reason='changed')
            path.rmdir()
            if os.fstat(fd).st_nlink or os.path.lexists(path):
                return dict(row, reason='changed')
            return dict(row, reason='removed')
    finally:
        os.close(fd)


def inspect(root, lock, owner, now, apply=False):
    rows = []
    for path in root.iterdir():
        if not re.fullmatch(r'voice-platform-delivery-[0-9a-f]{32}', path.name):
            continue
        try:
            rows.append(process(path, lock, owner, now, apply))
        except OSError:
            rows.append({'reason': 'inaccessible_or_changed', 'bytes': None, 'age_seconds': None})
    return rows


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--owner-uid', type=int, required=True)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    if args.owner_uid <= 0:
        parser.error('Supply the unprivileged delivery account UID')
    rows = inspect(Path('/tmp'), Path('/opt/voice-platform-releases/.install.lock'),
                   args.owner_uid, time.time(), args.apply)
    print(json.dumps({'mode': 'apply' if args.apply else 'report', 'attempts': rows}))
    if any(row['reason'] == 'inaccessible_or_changed' for row in rows):
        raise SystemExit(1)
