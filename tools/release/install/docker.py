"""Docker operations available to the installer: import, inspect, and guarded rollout."""
import json
import os
import subprocess
import tempfile
from pathlib import Path
from .timings import parse as rollout_timings
from .guards import installed_digests, writer_topology
from .paths import compose_arguments, image_pins, rollout_script
from .rollout_control import prepare as prepare_rollout
from .rollout_failure import classify as rollout_failure
from .continuity import plan, switch, watch
from .retire_worker.transition import prepare as prepare_retirement, require_absent
from tools.release.bundle.manifest import require


def docker(*args, env=None):
    return subprocess.check_output(["docker", *args], text=True, env=env).strip()


def load_images(directory, manifest):
    for service, component in manifest["components"].items():
        docker("load", "--input", str(directory / component["archive"]))
        digest = component["index_digest"]
        actual = docker("image", "inspect", "--format", "{{.Id}}", digest)
        require(actual == digest, "Imported OCI index differs")
        tag = f"voice-platform-{service}:{manifest['source_revision']}"
        docker("tag", digest, tag)
        require(docker("image", "inspect", "--format", "{{.Id}}", f"voice-platform-{service}@{digest}") == digest,
                "Digest-qualified local image reference is unavailable")
        (directory / (service + ".oci.json")).write_text(json.dumps({
            **component, "revision": manifest["source_revision"], "source_archive_sha256": manifest["source_archive_sha256"]
        }, sort_keys=True) + "\n", encoding="utf-8")


def deploy(directory, manifest, current=None, mark=None, legacy_upgrade=False, *, maintenance=False):
    mark = mark if mark is not None else lambda phase: None
    mark('deployment_configuration')
    arguments = compose_arguments(directory, manifest)
    environment = {**os.environ, "VOICE_PLATFORM_DIR": str(directory)}
    environment.pop('JOIN_SOUND_PROCESSOR_IMAGE', None)
    pins = image_pins(manifest)
    environment.update(pins)
    configuration = json.loads(docker('compose', *arguments, 'config', '--format', 'json', env=environment))
    for service in manifest['components']:
        expected = pins[service.upper().replace('-', '_') + '_IMAGE']
        actual = configuration.get('services', {}).get(service, {}).get('image')
        require(actual == expected, service + ' image differs from the release manifest')
    mark('deployment_writer_topology')
    writer_topology(configuration, docker('compose', *arguments, 'ps', '-q', 'api', env=environment))
    retire = prepare_retirement(docker, configuration, current, manifest, mark)
    if maintenance:
        # Explicit rollback always uses its original guarded launcher and migrations.
        current = None
    if current is not None or legacy_upgrade:
        mark('voice_preflight')
        if plan.compatible(current, manifest, directory):
            result = switch.apply(directory, manifest, configuration, docker, mark)
            retire()
            return result
        watch.require_idle(plan.endpoint(docker))
    if maintenance or current is not None or legacy_upgrade:
        environment['VOICE_PLATFORM_CHECK_IDLE'] = '1'
    with tempfile.TemporaryDirectory(prefix='voice-platform-rollout-') as temporary:
        phases = Path(temporary)/'phases.txt'
        phases.touch(mode=0o600)
        environment['VOICE_PLATFORM_DELIVERY_PHASES'] = str(phases)
        mark('deployment_rollout_preparation')
        script = prepare_rollout(rollout_script(directory), current, manifest, Path(temporary))
        mark('deployment_rollout')
        try:
            subprocess.run(["bash", str(script)], env=environment, check=True)
        except Exception:
            try:
                with phases.open('r', encoding='utf-8') as stream:
                    mark(rollout_failure(stream.read(8193)))
            except (OSError, UnicodeError):
                pass
            raise
        mark('deployment_rollout_timings')
        with phases.open('r', encoding='utf-8') as stream:
            result = rollout_timings(stream.read(8193))
        retire()
        return result


def verify_running(directory, manifest):
    for service, component in manifest["components"].items():
        digest = component["index_digest"]
        container = docker("compose", *compose_arguments(directory, manifest), "ps", "-q", service)
        require(bool(container) and "\n" not in container, "Expected one running " + service)
        installed_digests(digest, docker("image", "inspect", "--format", "{{.Id}}", f"voice-platform-{service}@{digest}"),
                          docker("inspect", "--format", "{{.Image}}", container),
                          docker("inspect", "--format", "{{.Config.Image}}", container), service)
    require_absent(docker, manifest)
