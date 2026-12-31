"""Update the single writer and web UI without replacing SFU or signaling proxy."""
import os
import subprocess
import tempfile
import time

from tools.release.bundle.manifest import require
from .. import timings
from ..paths import compose_arguments, rollout_script
from . import proxy, monitor
from .plan import endpoint, preserved
from .watch import Watch, participants, require_idle


def pin_images(directory, manifest):
    env = directory / '.env'
    images = {name.upper().replace('-', '_') + '_IMAGE': 'voice-platform-' + name + '@' + item['index_digest']
              for name, item in manifest['components'].items()}
    keys = {'API_IMAGE', 'WEB_IMAGE', 'JOIN_SOUND_PROCESSOR_IMAGE'}
    kept = [line for line in env.read_text().splitlines() if line.partition('=')[0] not in keys]
    with tempfile.NamedTemporaryFile(dir=directory, mode='w', delete=False) as stream:
        stream.write('\n'.join(kept + [k + '=' + v for k, v in images.items()]) + '\n')
    os.replace(stream.name, env)


def switch(compose, worker):
    services = ['join-sound-processor'] if worker else []
    inherited = {key: value for key, value in os.environ.items()
                 if key not in ('API_IMAGE', 'WEB_IMAGE', 'JOIN_SOUND_PROCESSOR_IMAGE')}
    subprocess.run([*compose, 'up', '-d', '--no-deps', '--no-build', *services, 'api', 'web'],
                   env=inherited, check=True)


def healthy(directory):
    from ..observation import health
    for attempt in range(10):
        try:
            return health(directory)
        except (ValueError, RuntimeError):
            if attempt == 9:
                raise
            time.sleep(1)


def apply(directory, manifest, config, docker, mark):
    started = int(time.time())
    helpers = rollout_script(directory).parent
    before = preserved(docker, config)
    service = endpoint(docker)
    with Watch(lambda: participants(service)) as watch:
        subprocess.run(['bash', str(helpers / 'assert-proxy-networks.sh'), str(directory)], check=True)
        probe = ['python3', str(helpers / 'livekit_private_path.py'), str(directory)]
        subprocess.run(probe, check=True)
        compose = ['docker', 'compose', *compose_arguments(directory)]
        subprocess.run([*compose, 'exec', '-T', 'proxy', 'caddy', 'validate',
                        '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile'], check=True)
        from ..observation import http_probe
        mark('http_preflight')
        with monitor.Monitor(lambda path: http_probe(directory, path)) as http:
            proxy.ensure(compose, lambda: require_idle(service))
            with proxy.barrier(compose):
                require(not watch.failed.is_set(), 'Voice continuity failed before service switch')
                require(not http.failed.is_set(), 'HTTP continuity failed before service switch')
                pin_images(directory, manifest)
                mark('deployment_rollout')
                switching = int(time.time())
                initial_samples = watch.samples
                switch(compose, 'join-sound-processor' in manifest['components'])
                mark('http_continuity')
                checking = int(time.time())
                healthy(directory)
                http.progress()
        mark('voice_continuity')
        require(before == preserved(docker, config), 'Infrastructure restarted during voice rollout')
        subprocess.run(probe, check=True)
        watch.require_progress(initial_samples)
        watch.require_progress(watch.samples)
    return timings.continuous([started, switching, checking, int(time.time())], watch.receipt(), http.receipt())
