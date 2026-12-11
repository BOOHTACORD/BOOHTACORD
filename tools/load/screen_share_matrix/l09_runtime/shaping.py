"""Apply one measured L09 trial at a time to owned media namespaces."""
import json

from tools.load.screen_share_matrix.l09_netem import Direction, compile_trial


class Shaping:
    def __init__(self, lab, trials):
        self.lab = lab
        self.trials = trials
        self.active = []
        self.index = 0

    def _direction(self, first, second, name):
        return Direction(name, self.lab.services[first].address, self.lab.services[second].address,
                         str(self.lab.subnet))

    def _paths(self, window):
        uplink = window.direction == 'sender-uplink'
        actor = 'sender' if uplink else 'viewer'
        primary = ((actor, 'sfu', 'sender-uplink') if uplink else
                   ('sfu', actor, 'one-receiver-downlink'))
        if window.impairment.axis != 'delay':
            return (primary,)
        reverse = (('sfu', actor, 'one-receiver-downlink') if uplink else
                   (actor, 'sfu', 'sender-uplink'))
        return primary, reverse

    def apply(self, index):
        if self.active or type(index) is not int or index != self.index:
            raise RuntimeError('Unexpected L09 impairment start')
        window = self.trials[index]
        for owner, peer, direction in self._paths(window):
            rules = compile_trial(self._direction(owner, peer, direction), window.impairment)
            for position, argv in enumerate(rules['creation']):
                self.lab.traffic_control(owner, argv)
                if position == 0:
                    self.active.append((owner, rules['removal']))
        return {'trial': index, 'state': 'apply', 'qdiscs': len(self.active)}

    def clear(self, capture=False):
        rows = []
        errors = []
        while self.active:
            owner, commands = self.active.pop()
            try:
                if capture:
                    records = json.loads(self.lab.traffic_control(
                        owner, ['tc', '-j', '-s', 'qdisc', 'show', 'dev', 'eth0']))
                    shaped = next(row for row in records if row['handle'] == '30:')
                    if shaped['packets'] <= 0:
                        raise RuntimeError('No media packets reached the configured L09 rule')
                    rows.append({'namespace': owner, 'packets': shaped['packets'],
                                 'bytes': shaped['bytes'], 'drops': shaped['drops'],
                                 'backlog': shaped['backlog'], 'options': shaped['options']})
            except Exception as exc:
                errors.append(exc)
            finally:
                for argv in commands:
                    try:
                        self.lab.traffic_control(owner, argv)
                    except Exception as exc:
                        errors.append(exc)
        if errors:
            raise RuntimeError('L09 traffic-control evidence or removal failed') from errors[0]
        return rows

    def remove(self, index):
        if not self.active or type(index) is not int or index != self.index:
            raise RuntimeError('Unexpected L09 impairment end')
        rows = self.clear(capture=True)
        self.index += 1
        return {'trial': index, 'state': 'remove', 'observedQdiscs': rows}

    def transition(self, request):
        index, state = request['trial'], request['state']
        if state == 'apply':
            return self.apply(index)
        if state == 'remove':
            return self.remove(index)
        raise ValueError('Unknown L09 traffic transition')
