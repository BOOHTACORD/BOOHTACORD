"""Switch verified images; restore once on failure while resource identity agrees."""
import subprocess
import time
from tools.release.install.continuity import plan, watch
from tools.release.install.continuity.idle import IDLE_REFUSED
from tools.release.install.paths import rollout_script
from tools.release.install.docker import docker, load_images, deploy, verify_running
from tools.release.install.runtime import prepare_environment
from .identity import identities


ADMISSION_NOT_ACQUIRED = 76


class SwitchRefused(RuntimeError):
    """The workload was never switched, so restoring it would cause downtime."""


def apply(directory, manifest, environment, source):
    try:
        watch.require_idle(plan.endpoint(docker))
        # Historical signed launchers may ignore the flag. Never silently run one.
        script = rollout_script(directory).read_text(encoding='utf-8')
        enable = script.index('|| enable_maintenance_admission')
        guard = script.index('VOICE_PLATFORM_CHECK_IDLE', enable)
        script.index('python3 -m tools.release.install.continuity.idle', guard,
                     script.index('up -d --wait livekit'))
    except Exception:
        raise SwitchRefused('Rollback voice preflight failed or unsupported') from None

    phases = []
    try:
        prepare_environment(directory, environment)
        load_images(directory, manifest)
        deploy(directory, manifest, current=source, maintenance=True, mark=phases.append)
    except Exception as error:
        if 'deployment_rollout' not in phases:
            raise SwitchRefused('Rollback preparation failed before switch') from error
        if (isinstance(error, subprocess.CalledProcessError) and error.returncode == ADMISSION_NOT_ACQUIRED
                and phases[-1] == 'rollout_after_maintenance_requested'):
            raise SwitchRefused('Maintenance admission was not acquired; original services unchanged') from error
        if (isinstance(error, subprocess.CalledProcessError) and error.returncode == IDLE_REFUSED
                and phases[-1] == 'rollout_after_maintenance_enabled'):
            raise SwitchRefused('Late voice check refused rollback; verify admission cleanup') from error
        raise
    verify_running(directory, manifest)


def restore(directory, manifest, environment, baseline, source):
    try:
        apply(directory, manifest, environment, source)
        if identities() != baseline:
            raise RuntimeError('Resource identity changed during restore')
    except Exception as error:
        raise RuntimeError('Current release restore failed; restore incomplete, operator action required') from error


def transition(previous_dir, previous, current_dir, current, environment, *, rehearse=False, observe=30):
    baseline = identities()
    try:
        apply(previous_dir, previous, environment, current)
        if identities() != baseline:
            raise RuntimeError('Resource identity changed; operator diagnosis required')
        if rehearse:
            time.sleep(observe)
            if identities() != baseline:
                raise RuntimeError('Resource identity changed; operator diagnosis required')
    except SwitchRefused:
        raise
    except BaseException:
        if identities() != baseline:
            raise RuntimeError('Resource identity changed; automatic restore is prohibited')
        restore(current_dir, current, environment, baseline, previous)
        raise
    if rehearse:
        restore(current_dir, current, environment, baseline, previous)
