"""Bounded continuity evidence shared by installer and delivery receipts."""
STAGES = {'before_switch', 'during_switch', 'after_switch'}
VOICE_PHASES = {'voice_' + stage + '_' + reason for stage in STAGES
                for reason in ('missing', 'unavailable', 'client_disconnect')}


def switch_result(phase, status=None):
    if phase not in VOICE_PHASES:
        raise ValueError('Invalid voice phase')
    if phase.startswith('voice_during_'):
        allowed = ('unknown', 'completed')
    elif phase.startswith('voice_before_'):
        allowed = ('not_started',)
    else:
        allowed = ('completed',)
    if status is None:
        return allowed[0]
    if status not in allowed:
        raise ValueError('Invalid voice switch status')
    return status


class VoiceFailure(ValueError):
    def __init__(self, stage, reason, affected):
        self.phase = 'voice_' + stage + '_' + reason
        self.affected = affected
        self.switch_status = switch_result(self.phase)
        super().__init__('Voice continuity: ' + self.phase)


def valid_count(phase, count):
    return phase in VOICE_PHASES and type(count) is int and 0 <= count <= 10000 and (
        count > 0 or phase.endswith('_unavailable'))


def validate_exits(voice):
    exits = voice.get('confirmed_exits')
    if (not isinstance(exits, dict) or not exits or not set(exits) <= STAGES
            or not all(type(count) is int and count > 0 for count in exits.values())
            or sum(exits.values()) > voice['participants']):
        raise ValueError('Invalid confirmed voice exits')
