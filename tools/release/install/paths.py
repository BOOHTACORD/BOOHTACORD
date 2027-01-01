"""Resolve canonical runtime paths while supporting already retained signed releases."""
from pathlib import Path


def retained_path(directory, canonical, legacy):
    path = Path(directory) / canonical
    return path if path.is_file() else Path(directory) / legacy


def image_pins(manifest):
    return {name.upper().replace('-', '_') + '_IMAGE': 'voice-platform-' + name + '@' + item['index_digest']
            for name, item in manifest['components'].items()}


def compose_arguments(directory, manifest=None):
    path = retained_path(directory, 'deploy/compose.yaml', 'compose.yaml')
    result = ['--project-directory', str(path.parent), '--env-file', str(directory / '.env'), '-f', str(path)]
    env = directory/'.env'
    overlay = directory/'deploy/join-sounds/compose.yaml'
    if manifest is not None:
        worker = 'join-sound-processor' in manifest['components']
        if worker and not overlay.is_file():
            raise ValueError('Worker topology is missing')
    else:
        worker = overlay.is_file() and env.is_file() and any(
            line.startswith('JOIN_SOUND_PROCESSOR_IMAGE=') for line in env.read_text().splitlines())
    if worker:
        result += ['-f', str(overlay)]
    return result


def rollout_script(directory):
    return retained_path(directory, 'tools/release/rollout/deploy-images.sh', 'scripts/deploy-images.sh')
