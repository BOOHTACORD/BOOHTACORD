"""Generate reviewable catalog updates. Never deploy or sign from this tool."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import tempfile

from tools.build.client_identity import ROOT, load as identity
from tools.release.client_updates.catalog import load, publisher_lock
from .plan import entry, PATH, update
from .releases import published


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--published', action='store_true', help='Verify Android, macOS and Windows releases')
    parser.add_argument('--write', action='store_true', help='Refresh local catalog for code review')
    args = parser.parse_args()
    path = ROOT / PATH
    original = load(path)
    native, windows = published() if args.published else ({}, None)
    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    result = update(original, identity('web'), native, now)
    if result != original:
        if not args.write:
            raise SystemExit('Client catalog drift. Run python -m tools.release.client_updates.sync --write'
                             + (' --published' if args.published else ''))
        with publisher_lock(path):
            if load(path) != original:
                raise ValueError('Concurrent catalog change')
            with tempfile.NamedTemporaryFile('w', dir=path.parent, encoding='utf-8',
                                             newline='\n', delete=False) as out:
                out.write(json.dumps(result, indent=2, ensure_ascii=False) + '\n')
            tmp = Path(out.name)
            try:
                tmp.chmod(0o644)
                os.replace(tmp, path)
            finally:
                tmp.unlink(missing_ok=True)
    print('Client catalog revision', result['catalog_revision'])
    if windows:
        target = entry(result, 'windows', 'x64')['target']
        if not target or windows != 'windows-v' + target['version'] or not target.get('install_artifact'):
            raise SystemExit('Run the signed Windows promotion for ' + windows)


if __name__ == '__main__':
    main()
