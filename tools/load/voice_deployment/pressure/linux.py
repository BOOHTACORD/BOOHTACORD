"""Linux cgroup v2 and network totals. Never emit addresses, descriptors or process IDs."""
import os
import re
from pathlib import Path


def cgroup_path(identity, entry):
    if not re.fullmatch('[a-f0-9]{64}', identity):
        raise ValueError('bad-container')
    allowed = (f'/system.slice/docker-{identity}.scope', f'/docker/{identity}')
    if not entry.startswith('0::') or entry[3:] not in allowed:
        raise ValueError('foreign-cgroup')
    return entry[3:]


def counters(devices, sockets):
    fields = ('rx_bytes', 'rx_drops', 'tx_bytes', 'tx_drops')
    network = dict.fromkeys(fields, 0)
    interfaces = 0
    for line in devices:
        name, _, data = line.partition(':')
        if name.strip() == 'lo':
            continue
        values = data.split()
        if len(values) != 16 or not all(v.isdecimal() for v in values):
            raise ValueError('bad-interface')
        interfaces += 1
        for field, column in zip(fields, (0, 3, 8, 11)):
            network[field] += int(values[column])
    if not interfaces:
        raise ValueError('missing-network')
    network['udp_open_socket_drops'] = 0
    for proto in ('tcp', 'udp'):
        send = receive = 0
        for family in (proto, proto + '6'):
            for line in sockets[family]:
                cols = line.split()
                if len(cols) < 10:
                    raise ValueError('bad-socket')
                if proto == 'tcp' and cols[3] == '0A':
                    continue  # Listen queues are connection counts, not bytes.
                tx, rx = cols[4].split(':')
                send += int(tx, 16)
                receive += int(rx, 16)
                if proto == 'udp':
                    if len(cols) < 13:
                        raise ValueError('missing-udp-drops')
                    network['udp_open_socket_drops'] += int(cols[-1])
        network[proto + '_send_queue'] = send
        network[proto + '_receive_queue'] = receive
    return network


def scope(pid, identity):
    proc = Path('/proc') / str(pid)
    path = cgroup_path(identity, (proc / 'cgroup').read_text().strip())
    if (proc / 'ns/net').samefile('/proc/self/ns/net'):
        raise ValueError('host-network')
    return Path('/sys/fs/cgroup') / path.lstrip('/')


def sample(pid, identity):
    group = scope(pid, identity)
    net = Path('/proc') / str(pid) / 'net'
    sockets = {name: (net / name).read_text().splitlines()[1:]
               for name in ('tcp', 'tcp6', 'udp', 'udp6')}
    row = counters((net / 'dev').read_text().splitlines()[2:], sockets)
    members = (group / 'cgroup.procs').read_text().split()
    if str(pid) not in members:
        raise ValueError('leader-missing')
    fds = rss = 0
    for member in members:
        proc = Path('/proc') / member
        scope(member, identity)
        fds += sum(1 for _ in (proc / 'fd').iterdir())
        rss += int((proc / 'statm').read_text().split()[1]) * os.sysconf('SC_PAGE_SIZE')
        scope(member, identity)
    cpu = dict(line.split() for line in (group / 'cpu.stat').read_text().splitlines())
    scope(pid, identity)
    return dict(row, rss_sum_bytes=rss, fd_sum=fds, processes=len(members),
                cpu_usec=int(cpu['usage_usec']), throttled_usec=int(cpu['throttled_usec']))
