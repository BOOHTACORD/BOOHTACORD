"""Finite public phases allowed in installer failure responses."""
from .continuity.outcome import VOICE_PHASES
from .rollout_failure import PHASES as ROLLOUT_FAILURE_PHASES

INSTALL_PHASES = frozenset({
    'http_preflight', 'http_continuity', 'voice_preflight', 'voice_continuity',
    'installer_start', 'argument_validation', 'bundle_checksum', 'release_lock',
    'disk_budget', 'docker_preflight', 'bundle_extract', 'bundle_verification',
    'running_release_check', 'compatibility_check', 'state_observation',
    'runtime_extract', 'attachment_headroom', 'release_directory',
    'environment_prepare', 'image_load', 'deployment', 'runtime_verification',
    'readback', 'installation_receipt', 'remote_setup', 'remote_arguments',
    'remote_stage', 'remote_files', 'remote_trust', 'remote_checksum',
    'installer_workspace', 'driver_extract', 'installer_bootstrap',
    'diagnostic_unavailable', 'deployment_configuration', 'deployment_writer_topology',
    'deployment_rollout_preparation', 'deployment_rollout_timings',
}) | ROLLOUT_FAILURE_PHASES | VOICE_PHASES
