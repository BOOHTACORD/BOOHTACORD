"""Resolve Windows command shims without changing the execution environment."""
import os
import shutil


def command_for_host(args, environment):
    if os.name == 'nt' and args and args[0] == 'npm':
        path = (environment or os.environ).get('PATH')
        executable = shutil.which('npm', path=path)
        if not executable:
            raise FileNotFoundError('npm was not found on the QA PATH')
        return (executable, *args[1:])
    return args
