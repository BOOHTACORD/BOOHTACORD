"""Local Windows QA must resolve commands without permitting remote Docker."""
import unittest
from unittest.mock import patch

from .services import local_docker, run


class WindowsHostTest(unittest.TestCase):
    def test_missing_npm_does_not_start_a_subprocess(self):
        with patch('tools.qa.client_lifecycle.services.os.name', 'nt'), \
             patch('tools.qa.client_lifecycle.host_command.shutil.which', return_value=None), \
             patch('tools.qa.client_lifecycle.services.subprocess.run') as invoke:
            with self.assertRaises(FileNotFoundError):
                run('npm', 'run', 'build')
        invoke.assert_not_called()

    def test_windows_npm_is_resolved_without_changing_other_arguments(self):
        with patch('tools.qa.client_lifecycle.services.os.name', 'nt'), \
             patch('tools.qa.client_lifecycle.host_command.shutil.which', return_value=r'C:\node\npm.cmd'), \
             patch('tools.qa.client_lifecycle.services.subprocess.run') as invoke:
            run('npm', 'run', 'build', cwd='workspace')
        invoke.assert_called_once_with((r'C:\node\npm.cmd', 'run', 'build'), check=True, cwd='workspace')

    def test_windows_local_pipe_must_target_linux_engine(self):
        with patch('tools.qa.client_lifecycle.services.os.name', 'nt'), \
             patch.dict('os.environ', {'DOCKER_HOST': 'npipe:////./pipe/dockerDesktopLinuxEngine'}), \
             patch('tools.qa.client_lifecycle.services.output', return_value='linux'):
            local_docker()
        for endpoint in ('npipe:////remote/pipe/docker_engine', 'npipe:////./pipe/untrusted'):
            with patch('tools.qa.client_lifecycle.services.os.name', 'nt'), \
                 patch.dict('os.environ', {'DOCKER_HOST': endpoint}):
                with self.assertRaises(ValueError):
                    local_docker()
        with patch('tools.qa.client_lifecycle.services.os.name', 'nt'), \
             patch.dict('os.environ', {'DOCKER_HOST': 'npipe:////./pipe/docker_engine'}), \
             patch('tools.qa.client_lifecycle.services.output', return_value='windows'):
            with self.assertRaises(ValueError):
                local_docker()
