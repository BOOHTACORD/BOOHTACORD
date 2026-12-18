"""Resume an interrupted upload within the original, finite delivery budget."""
import re
import tempfile
import time

from .commands import ExecutionFailed

MAX_ATTEMPTS = 12
CHECKSUM_TIMEOUT_SECONDS = 45
REMOTE_SIZE = b'''set -euo pipefail
stage=${1%/*}
if ! [[ -d "$stage" && ! -L "$stage" && "$(stat -c '%a' -- "$stage")" == 700 &&
        "$(stat -c '%u' -- "$stage")" == "$(id -u)" ]]; then
    printf 'INVALID\n'
elif [[ ! -e "$1" && ! -L "$1" ]]; then
    printf 'MISSING\n'
elif [[ -f "$1" && ! -L "$1" && "$(stat -c '%u' -- "$1")" == "$(id -u)" &&
        "$(stat -c '%h' -- "$1")" == 1 ]]; then
    stat -c '%s' -- "$1"
else
    printf 'INVALID\n'
fi
'''


def remote_size(execute, options, remote, destination, timeout):
    with tempfile.TemporaryFile() as script:
        script.write(REMOTE_SIZE)
        script.seek(0)
        raw = execute(['ssh', *options, remote, 'bash', '-s', '--', destination],
                      timeout, stdin=script, capture_limit=32)
    if raw == b'MISSING\n':
        return 0
    if not re.fullmatch(rb'[0-9]{1,10}\n', raw):
        raise ExecutionFailed('output')
    return int(raw)


def upload(execute, options, remote, sftp_remote, source, destination, digest, timeout,
           *, clock=time.monotonic, delay=time.sleep):
    local = source.as_posix()
    if (not source.is_absolute() or not re.fullmatch(r'[A-Za-z0-9._ /:\-]+', local)
            or not re.fullmatch(r'/tmp/voice-platform-delivery-[0-9a-f]{32}/[0-9a-f]{40}\.(?:release|installer)\.tar\.gz', destination)
            or not re.fullmatch(r'[0-9a-f]{64}', digest)):
        raise ValueError('Unsafe delivery transfer identity')
    source_size = source.stat().st_size
    deadline = clock() + timeout

    def remaining():
        seconds = deadline - clock()
        if seconds <= 0:
            raise ExecutionFailed('timeout')
        return seconds

    for attempt in range(MAX_ATTEMPTS):
        checking = True
        try:
            offset = remote_size(execute, options, remote, destination,
                                 min(CHECKSUM_TIMEOUT_SECONDS, remaining())) if attempt else 0
            if offset > source_size:
                raise ExecutionFailed('output')
            if offset < source_size:
                checking = False
                verb = 'reput' if offset else 'put'
                with tempfile.TemporaryFile() as batch:
                    batch.write(f'{verb} "{local}" "{destination}"\n'.encode())
                    batch.seek(0)
                    execute(['sftp', '-b', '-', *options, sftp_remote], remaining(), stdin=batch)
            checking = True
            result = execute(['ssh', *options, remote, 'sha256sum', '--', destination],
                             min(CHECKSUM_TIMEOUT_SECONDS, remaining()), capture_limit=512)
            if result != f'{digest}  {destination}\n'.encode():
                raise ExecutionFailed('output')
            return b''
        except ExecutionFailed as error:
            retryable = error.code == 'exit' or (checking and error.code == 'timeout')
            if not retryable or attempt + 1 == MAX_ATTEMPTS:
                raise
            wait = min(2 ** attempt, 10, remaining())
            print(f'Delivery upload reconnect: attempt {attempt + 2}/{MAX_ATTEMPTS}', flush=True)
            delay(wait)
