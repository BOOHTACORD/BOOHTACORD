"""Compile bounded L09 Linux tc/netem argv arrays for one impairment axis.
Pure compilation: no shell, no side effects. local_ip is the attaching node, remote_ip
the peer; both live in one owned RFC1918 subnet. Uplink shapes sender egress towards
the SFU UDP mux (UDP dst port 7882); downlink shapes SFU egress towards one receiver
(UDP src port 7882). Root is a 3-band prio; unmatched control stays in healthy class
1:1; only the u32-filtered SFU media flow reaches shaped class 1:3 (child handle 30:,
netem limit 120). Loss is seeded gemodel (enter derived, exit 20%, bad 90%, good 0%);
RTT splits half per egress path; commands add, never replace; rules prove no health or L09.
"""
import hashlib
import ipaddress
from dataclasses import dataclass
from typing import Optional

IFACE, SFU_PORT, SHAPED_CLASS, AXES = 'eth0', 7882, '1:3', ('bandwidth', 'loss', 'delay')
BANDWIDTH_KBPS, LOSS_PERCENT, RTT_MS, JITTER_MS = (2500, 1000), (1, 3), (50, 150), (10, 40)
LOSS_EXIT, LOSS_BAD, NOT_RUN = 20.0, 90.0, 'NOT_RUN'
RFC1918 = tuple(ipaddress.IPv4Network(c) for c in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'))

@dataclass(frozen=True)
class Direction:
    name: str
    local_ip: str
    remote_ip: str
    network: str

@dataclass(frozen=True)
class Impairment:
    axis: str
    bandwidth_kbps: Optional[int] = None
    loss_percent: Optional[int] = None
    rtt_ms: Optional[int] = None
    jitter_ms: Optional[int] = None

def validate_impairment(imp):
    if imp.axis not in AXES:
        raise ValueError(f'unknown impairment axis: {imp.axis}')
    values = (('bandwidth', imp.bandwidth_kbps, BANDWIDTH_KBPS),
              ('loss', imp.loss_percent, LOSS_PERCENT), ('delay', imp.rtt_ms, RTT_MS))
    if [a for a, v, _ in values if v is not None] != [imp.axis]:
        raise ValueError(f'axis {imp.axis} needs exactly one matching value set')
    for label, value, enum in values:
        if value is not None and value not in enum:
            raise ValueError(f'{label} must be one of {enum}')
    if imp.jitter_ms is not None and (imp.jitter_ms not in JITTER_MS or imp.axis != 'delay'):
        raise ValueError(f'jitter must be one of {JITTER_MS} ms and delay-axis only')

def derived_enter_percent(aggregate_percent):
    """enter = aggregate*exit/(bad - aggregate): steady bad-state occupancy is
    aggregate/bad; balancing transitions gives this for exit 20%, bad 90%, good 0%."""
    if aggregate_percent not in LOSS_PERCENT:
        raise ValueError(f'aggregate loss must be one of {LOSS_PERCENT} percent')
    return aggregate_percent * LOSS_EXIT / (LOSS_BAD - aggregate_percent)

def _u32_filter(direction):
    port = 'dport' if direction.name == 'sender-uplink' else 'sport'
    return ['tc', 'filter', 'add', 'dev', IFACE, 'parent', '1:', 'protocol', 'ip', 'prio', '1', 'u32',
            'match', 'ip', 'src', f'{direction.local_ip}/32', 'match', 'ip', 'dst', f'{direction.remote_ip}/32',
            'match', 'ip', 'protocol', '17', '0xff', 'match', 'ip', port, f'{SFU_PORT}', '0xffff',
            'flowid', SHAPED_CLASS]

def _shape(imp, seed):
    head = ['tc', 'qdisc', 'add', 'dev', IFACE, 'parent', SHAPED_CLASS, 'handle', '30:']
    if imp.axis == 'bandwidth':
        return head + ['netem', 'limit', '120', 'rate', f'{imp.bandwidth_kbps}kbit']
    if imp.axis == 'loss':
        return head + ['netem', 'limit', '120', 'loss', 'gemodel',
                       f'{derived_enter_percent(imp.loss_percent):.6f}%', f'{LOSS_EXIT:g}%',
                       f'{LOSS_BAD:g}%', '0%', 'seed', f'{seed}']
    delay = [f'{imp.rtt_ms / 2:g}ms'] + ([f'{imp.jitter_ms / 2:g}ms'] if imp.jitter_ms is not None else [])
    return head + ['netem', 'limit', '120', 'delay'] + delay

def _validate_direction(direction):
    if direction.name not in ('sender-uplink', 'one-receiver-downlink'):
        raise ValueError(f'unknown L09 direction: {direction.name}')
    try:
        network = ipaddress.IPv4Network(direction.network, strict=True)
        local, remote = map(ipaddress.IPv4Address, (direction.local_ip, direction.remote_ip))
    except ValueError:
        raise ValueError('need an explicit owned IPv4 network plus two IPv4 addresses')
    if not any(network.subnet_of(scope) for scope in RFC1918):
        raise ValueError(f'network {network} is outside owned RFC1918 space')
    for label, address in (('local', local), ('remote', remote)):
        if address not in network or address in (network.network_address, network.broadcast_address):
            raise ValueError(f'{label} IP {address} must be an owned unicast host in {network}')
    if local == remote:
        raise ValueError('local and remote IPs must differ')

def compile_trial(direction, imp):
    """Compile one-axis creation/status/removal argv sets; reject bad input."""
    _validate_direction(direction)
    validate_impairment(imp)
    seed = None if imp.axis != 'loss' else int(hashlib.sha256(
        f'{direction.name}|loss|{imp.loss_percent}'.encode('ascii')).hexdigest()[:8], 16)
    axis_field = {'bandwidth': 'bandwidth_kbps', 'loss': 'loss_percent', 'delay': 'rtt_ms'}
    axis_value = {'bandwidth': imp.bandwidth_kbps, 'loss': imp.loss_percent, 'delay': imp.rtt_ms}
    requested = {'axis': imp.axis, axis_field[imp.axis]: axis_value[imp.axis]}
    if imp.axis == 'delay' and imp.jitter_ms is not None:
        requested['jitter_ms'] = imp.jitter_ms
    loss_model = None if imp.axis != 'loss' else {
        'model': 'gemodel', 'aggregate_percent': imp.loss_percent,
        'enter_percent': derived_enter_percent(imp.loss_percent),
        'exit_percent': LOSS_EXIT, 'bad_state_loss_percent': LOSS_BAD,
        'good_state_loss_percent': 0, 'seed': seed}
    return {
        'creation': [['tc', 'qdisc', 'add', 'dev', IFACE, 'root', 'handle', '1:', 'prio',
                      'bands', '3', 'priomap'] + ['0'] * 16, _shape(imp, seed), _u32_filter(direction)],
        'status': [['tc', '-s', part, 'show', 'dev', IFACE] for part in ('qdisc', 'filter', 'class')],
        'removal': [['tc', 'qdisc', 'del', 'dev', IFACE, 'root']],
        'receipt': {'direction': direction.name, 'requested': requested,
                    'observed': NOT_RUN, 'loss_model': loss_model,
                    'units': {'bandwidth': 'kilobits per second', 'loss': 'percent of packets',
                              'delay': 'milliseconds end-to-end, base and jitter split per path',
                              'configured_base_ms': imp.rtt_ms / 2 if imp.axis == 'delay' else None,
                              'configured_jitter_ms': imp.jitter_ms / 2 if imp.jitter_ms is not None else None},
                    'limitation': 'argv compilation only; rules prove neither health nor L09'},
        'outcome': NOT_RUN,
    }