"""Scope the macOS SDK and Colima settings to one native QA invocation."""
from contextlib import contextmanager
import os


@contextmanager
def colima_native_environment():
    sdk = '/opt/homebrew/share/android-commandlinetools'
    settings = {
        'ANDROID_HOME': sdk,
        'ANDROID_SDK_ROOT': sdk,
        'JAVA_HOME': '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
        'DOCKER_CONTEXT': 'colima-boohtacord-qa',
        'PATH': sdk + '/platform-tools:/opt/homebrew/bin:' + os.environ.get('PATH', ''),
    }
    previous = {key: os.environ.get(key) for key in settings}
    try:
        os.environ.update(settings)
        yield
    finally:
        for key, value in previous.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
