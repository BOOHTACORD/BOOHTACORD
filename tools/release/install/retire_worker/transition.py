"""Stop only the previous signed worker after a successful three-to-two rollout."""
import json

from tools.release.bundle.manifest import WORKER, hex_value, require

PROJECT = 'voice-platform'


def running(docker):
    return docker('ps', '--no-trunc', '-q', '--filter', 'label=com.docker.compose.project=' + PROJECT,
                  '--filter', 'label=com.docker.compose.service=' + WORKER)


def require_absent(docker, target):
    if WORKER not in target['components']:
        require(not running(docker), 'Unexpected active worker for two-component release')


def prepare(docker, configuration, current, target, mark):
    previous = (current or {}).get('components', {}).get(WORKER)
    if WORKER in target['components']:
        return lambda: None
    if not previous:
        # A retry may see the new API/Web revision even if retirement failed.
        # Without the previous signed worker pin we can only refuse the rollout.
        require_absent(docker, target)

        def verify():
            mark('runtime_verification')
            require_absent(docker, target)

        return verify

    require(configuration.get('name') == PROJECT and WORKER not in configuration['services'],
            'Unexpected Compose topology for worker retirement')
    original = running(docker)
    if original:
        require(hex_value(original, 64), 'Expected only one previous worker')
        row, = json.loads(docker('container', 'inspect', original))
        labels = row['Config']['Labels']
        require(row['Id'] == original and labels.get('com.docker.compose.project') == PROJECT
                and labels.get('com.docker.compose.service') == WORKER
                and labels.get('com.docker.compose.oneoff', '').lower() == 'false',
                'Cannot establish previous worker ownership')
        # Docker stores may expose an image ID distinct from the OCI index.
        # Resolve the signed pin directly, never a tag or container-supplied name.
        pin = f"voice-platform-{WORKER}@{previous['index_digest']}"
        require(row['Config']['Image'] == pin, 'Previous worker reference differs from signed release')
        image = docker('image', 'inspect', '--format', '{{.Id}}', pin)
        require(image.startswith('sha256:') and hex_value(image[7:], 64) and row['Image'] == image,
                'Previous worker ID differs from the resolved image')

    def retire():
        mark('runtime_verification')
        # A partial restore may never have started the worker. Never stop a replacement.
        active = running(docker)
        if active:
            require(active == original, 'Worker changed during rollout')
            docker('container', 'stop', '--time', '10', original)
            require(not running(docker), 'Worker still active after two-component rollout')

    return retire
