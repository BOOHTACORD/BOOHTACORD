"""Second check once the maintenance gate has closed to incoming calls."""
from ..docker import docker
from .plan import endpoint
from .watch import require_idle


if __name__ == '__main__':
    require_idle(endpoint(docker))
