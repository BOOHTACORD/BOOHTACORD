"""Docker operations available to the installer: import, inspect, and guarded rollout."""
import json
import os
import subprocess
import tempfile
from pathlib import Path
from .timings import parse as rollout_timings
from .guards import installed_digests, writer_topology
from .paths import compose_arguments, rollout_script
from .rollout_control import prepare as prepare_rollout
from .rollout_failure import classify as rollout_failure
from .continuity import plan, switch, watch
from tools.release.bundle.manifest import require


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()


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


def deploy(directory, manifest, current=None, mark=None, legacy_upgrade=False):
    mark = mark if mark is not None else lambda phase: None
    arguments = compose_arguments(directory)
    mark('deployment_configuration')
    configuration = json.loads(docker('compose', *arguments, 'config', '--format', 'json'))
    mark('deployment_writer_topology')
    writer_topology(configuration, docker('compose', *arguments, 'ps', '-q', 'api'))
    if current is not None or legacy_upgrade:
        mark('voice_preflight')
        if plan.compatible(current, manifest, directory):
            return switch.apply(directory, manifest, configuration, docker, mark)
        watch.require_idle(plan.endpoint(docker))
    environment = {**os.environ, "VOICE_PLATFORM_DIR": str(directory)}
    if current is not None or legacy_upgrade:
        environment['VOICE_PLATFORM_CHECK_IDLE'] = '1'
    for service, component in manifest["components"].items():
        environment[service.upper().replace('-', '_') + "_IMAGE"] = f"voice-platform-{service}@{component['index_digest']}"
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
            return rollout_timings(stream.read(8193))


def verify_running(directory, manifest):
    for service, component in manifest["components"].items():
        digest = component["index_digest"]
        container = docker("compose", *compose_arguments(directory), "ps", "-q", service)
        require(bool(container) and "\n" not in container, "Expected one running " + service)
        installed_digests(digest, docker("image", "inspect", "--format", "{{.Id}}", f"voice-platform-{service}@{digest}"),
                          docker("inspect", "--format", "{{.Image}}", container),
                          docker("inspect", "--format", "{{.Config.Image}}", container), service)
