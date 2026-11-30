"""Validate the repository normative packet without workstation-specific inputs."""
import json
import os
import sys
from pathlib import Path
from .verify import verify


def main():
    try:
        result = verify(Path(__file__).resolve().parents[3], os.environ.get('VOICE_PLATFORM_APPROVED_SPEC_PATH'))
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f'Traceability FAIL: {error}', file=sys.stderr)
        return 1
    print('Traceability PASS (source availability / provenance / ID coverage only):')
    print(json.dumps(result, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
