"""Serve the opt-in comparison; credentials and faults remain in the owned fixture."""
import hashlib
import json
from pathlib import Path
import shutil
import socket
import ssl
import time

from tools.qa.electron_windows.fixture import Stack
from tools.qa.voice_recovery.control import outage_control


def main():
    root = Path(__file__).resolve().parents[3]
    work = root / '.out/fixture880'
    work.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(Path(__file__).with_name('pattern.html'), work / 'pattern.html')
    stack = Stack(root, work)
    try:
        stack.start()
        with socket.create_connection(('127.0.0.1', 4910), timeout=10) as plain:
            with ssl._create_unverified_context().wrap_socket(plain, server_hostname='localhost') as secure:
                pin = hashlib.sha256(secure.getpeercert(binary_form=True)).hexdigest()
        with outage_control(stack) as control:
            output = root / '.out/native880'
            output.mkdir(exist_ok=False)
            configuration = dict(
                QA_API_BASE='https://localhost:4910/api/v1', QA_CERT_SHA256=pin,
                QA_PASSWORD=stack.password, QA_CONTROL_URL=control['base'],
                QA_CONTROL_TOKEN=control['token'], QA_880_OUTPUT=str(output),
            )
            private = root / '.out/defines880.json'
            private.write_text(json.dumps(configuration), encoding='utf-8')
            private.chmod(0o600)
            print('OWNED_FIXTURE880_READY', flush=True)
            deadline = time.monotonic() + 14400
            while not (root / '.out/finish-fixture880').exists():
                if time.monotonic() > deadline:
                    raise TimeoutError('Owned research session budget exceeded')
                time.sleep(.5)
    finally:
        stack.close()
        print('OWNED_FIXTURE880_CLEANED', flush=True)


if __name__ == '__main__':
    main()
