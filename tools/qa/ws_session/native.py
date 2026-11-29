"""Run the real native driver tests using existing backend module dependencies."""
import json
from pathlib import Path
import subprocess


def main():
    root = Path(__file__).resolve().parents[3]
    files = sorted(str(path) for path in (root/'tools/qa/ws_session/socket_driver').glob('*.go'))
    value = subprocess.run(['go', 'test', '-race', '-count=1', '-json', *files], cwd=root/'backend',
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=180)
    rows = [json.loads(line) for line in value.stdout.splitlines() if line.startswith('{')]
    tests = [row for row in rows if row.get('Test')]
    if value.returncode or sum(row.get('Action') == 'pass' for row in tests) != 2 or any(
            row.get('Action') in ('fail', 'skip') for row in tests):
        raise SystemExit('Native socket observation regression failed')
    print('Native socket observations2/2 PASS; race/0skips')


if __name__ == '__main__':
    main()
