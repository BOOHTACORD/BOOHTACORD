"""Second check once the maintenance gate has closed to incoming calls."""
import sys
from ..docker import docker
from .plan import endpoint
from .watch import require_idle


# A guarded rollback can distinguish refusal before rollout from a broken switch.
IDLE_REFUSED = 75


def main():
    try:
        require_idle(endpoint(docker))
    except Exception:
        print("Voice room busy or SFU unavailable after admission closed.", file=sys.stderr)
        raise SystemExit(IDLE_REFUSED) from None


if __name__ == '__main__':
    main()
