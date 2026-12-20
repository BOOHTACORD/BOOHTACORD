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


def _network_list(service):
    networks = service.get("networks", [])
    return list(networks) if isinstance(networks, list) else list(networks)


def metrics_reachable_peers(deploy, observability_compose):
    services = dict(deploy.get("services", {}))
    services.update(observability_compose.get("services", {}))
    server_networks = set(_network_list(services.get("livekit", {})))
    return {name for name, service in services.items() if name != "livekit" and
            server_networks.intersection(_network_list(service))}
