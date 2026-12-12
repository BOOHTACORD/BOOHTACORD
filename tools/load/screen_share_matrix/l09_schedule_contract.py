"""Verify that the L09 browser and impairment compiler receive the same plan."""
from tools.load.screen_share_matrix.l09_netem import BANDWIDTH_KBPS, JITTER_MS, LOSS_PERCENT, RTT_MS


def _edges(value):
    if not isinstance(value, (tuple, list)):
        raise ValueError('L09 subscriptions must be an ordered sequence')
    edges = []
    for pair in value:
        if not isinstance(pair, (tuple, list)) or len(pair) != 2 or not all(isinstance(actor, str) for actor in pair):
            raise ValueError('L09 subscription edges require two actor identities')
        edges.append(tuple(pair))
    return tuple(edges)


def validate_contract(plan, profile, room):
    edges = _edges(room.get('subscriptions'))
    if _edges(plan.get('subscriptions')) != edges:
        raise ValueError('L09 flat subscriptions must match the room graph')
    published = set(room.get('publishers') or ())
    if any(source not in published for _, source in edges):
        raise ValueError('Each L09 source must be a designated screen publisher')
    definitions = profile.get('impairments')
    if not isinstance(definitions, (tuple, list)) or len(definitions) != 2:
        raise ValueError('L09 must have two independent impairment targets')
    for entry, target in zip(definitions, ('sender-uplink', 'one-receiver-downlink'), strict=True):
        expected = {'target': target, 'bandwidth_kbps': list(BANDWIDTH_KBPS),
                    'loss_percent': list(LOSS_PERCENT), 'rtt_ms': list(RTT_MS),
                    'jitter_ms': list(JITTER_MS), 'burst_loss': True}
        if entry != expected or entry['burst_loss'] is not True:
            raise ValueError(f'Unexpected impairment settings for L09 {target}')
    return edges
