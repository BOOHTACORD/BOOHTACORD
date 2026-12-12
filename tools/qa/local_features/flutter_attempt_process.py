"""Run Flutter with timeout cleanup scoped to the process started here."""
import os
from pathlib import Path
import subprocess

from .process import run_owned


def run_flutter(argv, *, timeout, **options):
    if os.name != 'nt':
        return run_owned(argv, timeout=timeout, **options)

    # Batch files use Windows command parsing. The capture caller supplies a
    # fixed command and restricts every variable argument to safe characters.
    with subprocess.Popen(argv, **options) as process:
        try:
            code = process.wait(timeout=timeout)
        except (subprocess.TimeoutExpired, KeyboardInterrupt):
            if process.poll() is None:
                taskkill = Path(os.environ['SystemRoot']) / 'System32' / 'taskkill.exe'
                try:
                    subprocess.run(
                        [taskkill, '/PID', str(process.pid), '/T', '/F'],
                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                        timeout=10, check=True,
                    )
                except (OSError, subprocess.SubprocessError) as error:
                    if process.poll() is None:
                        process.kill()
                    raise OSError('could not verify termination of the owned Flutter process tree') from error
            process.wait(timeout=10)
            raise
        if code:
            raise subprocess.CalledProcessError(code, argv)
