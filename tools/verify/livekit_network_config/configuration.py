"""Load the exact deployment and monitoring configurations for verification."""
import yaml


def read(root, path):
    with (root / path).open(encoding="utf-8") as source:
        return yaml.safe_load(source)


def load_configs(root):
    livekit = read(root, "deploy/livekit/livekit.yaml")
    deploy = read(root, "deploy/compose.yaml")
    for path in ("deploy/operators.yaml", "deploy/livekit/compose.yaml"):
        included = read(root, path)
        deploy["services"].update(included.get("services", {}))
        deploy["networks"].update(included.get("networks", {}))
    observability = read(root, "docker/observability/compose.yaml")
    prometheus = read(root, "docker/observability/prometheus.yaml")
    alerts = read(root, "docker/observability/livekit-network-alerts.yaml")
    return livekit, deploy, observability, prometheus, alerts
